import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { generateScheduleJobs, validateSlot, localToUtc, type SlotConfig, type SendMode } from '@/lib/scheduleEngine'
import {
  findUnauthorizedListNames,
  findUnauthorizedListNamesForRecipients,
  formatUnauthorizedListsError,
} from '@/lib/recipientListAuth'

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const {
      planName,
      clientId,
      groupId,
      inboxIds,
      recipientIds,       // legacy: explicit IDs
      recipientListIds,   // new: list IDs (resolved server-side, de-duped)
      messageSetId,
      timezone,
      slots,
      sendMode,
    } = body
    const mode: SendMode = sendMode === 'broadcast' ? 'broadcast' : 'roundrobin'
    const effectiveMessageSetId = messageSetId || '__inbox__'

    // Validation
    if (!planName?.trim()) return NextResponse.json({ error: 'Plan name is required' }, { status: 400 })
    if (!clientId) return NextResponse.json({ error: 'Client is required' }, { status: 400 })
    if (!groupId) return NextResponse.json({ error: 'Group is required' }, { status: 400 })
    if (!inboxIds?.length) return NextResponse.json({ error: 'At least one sender inbox is required' }, { status: 400 })
    if (!recipientIds?.length && !recipientListIds?.length) return NextResponse.json({ error: 'At least one recipient or recipient list is required' }, { status: 400 })
    if (!slots?.length) return NextResponse.json({ error: 'At least one schedule slot is required' }, { status: 400 })

    const tz = timezone || 'Asia/Kolkata'

    // Validate all slots
    const slotErrors: Record<number, string[]> = {}
    slots.forEach((slot: SlotConfig, i: number) => {
      const errs = validateSlot(slot, tz)
      if (errs.length) slotErrors[i] = errs
    })
    if (Object.keys(slotErrors).length > 0) {
      return NextResponse.json({ error: 'Slot validation failed', slotErrors }, { status: 400 })
    }

    // Load and validate inboxes
    const inboxes = await prisma.inbox.findMany({ where: { id: { in: inboxIds } } })
    const disconnected = inboxes.filter(i => i.connectionStatus === 'disconnected' || i.status !== 'active')
    if (disconnected.length > 0) {
      return NextResponse.json({
        error: `Cannot schedule: ${disconnected.map(i => i.email).join(', ')} are disconnected or inactive.`
      }, { status: 400 })
    }
    if (effectiveMessageSetId === '__inbox__') {
      const missingContent = inboxes.filter(i => !i.defaultMessageSetId)
      if (missingContent.length > 0) {
        return NextResponse.json({
          error: `Cannot schedule: inbox(es) ${missingContent.map(i => i.email).join(', ')} have no assigned content. Assign mail content in Inboxes first.`
        }, { status: 400 })
      }
    }

    // Resolve recipients: from explicit IDs + from lists (de-duped)
    let resolvedRecipientIds: string[] = Array.isArray(recipientIds) ? recipientIds : []
    if (recipientListIds?.length) {
      const unauthorizedLists = await findUnauthorizedListNames(prisma, recipientListIds)
      if (unauthorizedLists.length > 0) {
        return NextResponse.json(
          { error: formatUnauthorizedListsError(unauthorizedLists, 'schedule') },
          { status: 400 }
        )
      }
      const listRecipients = await prisma.recipient.findMany({
        where: { recipientListId: { in: recipientListIds }, status: 'active' },
        select: { id: true },
      })
      resolvedRecipientIds = [...new Set([...resolvedRecipientIds, ...listRecipients.map(r => r.id)])]
    }

    const unauthorizedFromIds = await findUnauthorizedListNamesForRecipients(prisma, resolvedRecipientIds)
    if (unauthorizedFromIds.length > 0) {
      return NextResponse.json(
        { error: formatUnauthorizedListsError(unauthorizedFromIds, 'schedule') },
        { status: 400 }
      )
    }

    // Load and validate recipients
    const recipients = await prisma.recipient.findMany({ where: { id: { in: resolvedRecipientIds } } })
    const inactiveRecipients = recipients.filter(r => r.status !== 'active')
    if (inactiveRecipients.length > 0) {
      return NextResponse.json({
        error: `Cannot schedule: ${inactiveRecipients.map(r => r.email).join(', ')} are inactive.`
      }, { status: 400 })
    }

    // Generate jobs deterministically
    const inboxEntries = inboxes.map(i => ({ id: i.id, email: i.email, defaultMessageSetId: i.defaultMessageSetId }))
    const recipientEntries = recipients.map(r => ({ id: r.id, email: r.email }))
    const jobs = generateScheduleJobs(slots, inboxEntries, recipientEntries, effectiveMessageSetId, tz, mode)

    if (jobs.length === 0) {
      return NextResponse.json({ error: 'No email jobs were generated.' }, { status: 400 })
    }
    if (jobs.some(j => !j.messageSetId)) {
      return NextResponse.json({ error: 'One or more selected inboxes have no assigned mail content.' }, { status: 400 })
    }

    // NOTE: prisma.$transaction() (both array and async forms) are incompatible with
    // PgBouncer in transaction pooling mode (Supabase port 6543).
    // We use sequential plain Prisma calls instead.

    // 1. Create the SchedulePlan
    const plan = await prisma.schedulePlan.create({
      data: {
        name: planName.trim(),
        clientId,
        groupId: groupId || null,
        timezone: tz,
        status: 'Scheduled',
      },
    })

    // 2. Create ScheduleSlots one-by-one (sequential to preserve order)
    const createdSlots: Awaited<ReturnType<typeof prisma.scheduleSlot.create>>[] = []
    for (let i = 0; i < slots.length; i++) {
      const slot: SlotConfig = slots[i]
      const created = await prisma.scheduleSlot.create({
        data: {
          schedulePlanId: plan.id,
          slotNumber: i + 1,
          scheduledDate: slot.scheduledDate,
          startTime: slot.startTime,
          emailCount: slot.emailCount,
          intervalMinutes: slot.intervalMinutes || 0,
          messageSetId: slot.messageSetId || null,
          usePlanSenders: true,
          usePlanRecipients: true,
          status: 'Scheduled',
        },
      })
      createdSlots.push(created)
    }

    // Build slot id map: slotIndex (sorted position) → DB slot id
    // IMPORTANT: must use the same sort as generateScheduleJobs — timezone-aware UTC via localToUtc()
    // Using server local time here caused wrong scheduleSlotId assignments on Render (UTC server)
    const slotIdByIndex: Record<number, string> = {}
    const sortedSlotIndices = [...slots.keys()].sort((a, b) => {
      const ta = localToUtc(slots[a].scheduledDate, slots[a].startTime, tz).getTime()
      const tb = localToUtc(slots[b].scheduledDate, slots[b].startTime, tz).getTime()
      return ta - tb
    })
    sortedSlotIndices.forEach((originalIndex, sortedPosition) => {
      slotIdByIndex[sortedPosition] = createdSlots[originalIndex].id
    })

    // 3. Create ScheduledEmail records with createMany (single SQL INSERT)
    await prisma.scheduledEmail.createMany({
      data: jobs.map(job => ({
        clientId,
        groupId: groupId || null,
        inboxId: job.inboxId,
        recipientId: job.recipientId,
        messageSetId: job.messageSetId,
        scheduledAt: new Date(job.scheduledAt),
        status: 'Scheduled',
        schedulePlanId: plan.id,
        scheduleSlotId: slotIdByIndex[job.slotIndex] || null,
      })),
    })

    // Fetch emails back to get their IDs
    const emails = await prisma.scheduledEmail.findMany({
      where: { schedulePlanId: plan.id },
      select: { id: true },
    })

    // 4. Log activity
    await prisma.activityLog.create({
      data: {
        message: `Schedule plan "${planName.trim()}" created: ${slots.length} slot(s), ${emails.length} email(s) queued`,
        level: 'info',
        category: 'user_action',
      },
    })

    const result = { plan, slots: createdSlots, emails }

    return NextResponse.json({
      planId: result.plan.id,
      slotsCreated: result.slots.length,
      created: result.emails.length,
    }, { status: 201 })
  } catch (e) {
    console.error('Schedule plan creation error:', e)
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
