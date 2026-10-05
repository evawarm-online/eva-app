import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { generateScheduleJobs, validateSlot, localToUtc, type SlotConfig, type SendMode } from '@/lib/scheduleEngine'

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const {
      planName,
      clientId,
      groupId,
      inboxIds,
      recipientIds,
      messageSetId,
      timezone,
      slots,
      sendMode,
    } = body
    const mode: SendMode = sendMode === 'broadcast' ? 'broadcast' : 'roundrobin'

    // Validation
    if (!planName?.trim()) return NextResponse.json({ error: 'Plan name is required' }, { status: 400 })
    if (!clientId) return NextResponse.json({ error: 'Client is required' }, { status: 400 })
    if (!groupId) return NextResponse.json({ error: 'Group is required' }, { status: 400 })
    if (!inboxIds?.length) return NextResponse.json({ error: 'At least one sender inbox is required' }, { status: 400 })
    if (!recipientIds?.length) return NextResponse.json({ error: 'At least one recipient is required' }, { status: 400 })
    if (!messageSetId) return NextResponse.json({ error: 'Message set is required' }, { status: 400 })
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

    // Load and validate recipients
    const recipients = await prisma.recipient.findMany({ where: { id: { in: recipientIds } } })
    const inactiveRecipients = recipients.filter(r => r.status !== 'active')
    if (inactiveRecipients.length > 0) {
      return NextResponse.json({
        error: `Cannot schedule: ${inactiveRecipients.map(r => r.email).join(', ')} are inactive.`
      }, { status: 400 })
    }

    // Generate jobs deterministically
    const inboxEntries = inboxes.map(i => ({ id: i.id, email: i.email }))
    const recipientEntries = recipients.map(r => ({ id: r.id, email: r.email }))
    const jobs = generateScheduleJobs(slots, inboxEntries, recipientEntries, messageSetId, tz, mode)

    if (jobs.length === 0) {
      return NextResponse.json({ error: 'No email jobs were generated.' }, { status: 400 })
    }

    // Create everything in a single transaction
    const result = await prisma.$transaction(async (tx) => {
      // 1. Create the SchedulePlan
      const plan = await tx.schedulePlan.create({
        data: {
          name: planName.trim(),
          clientId,
          groupId: groupId || null,
          timezone: tz,
          status: 'Scheduled',
        },
      })

      // 2. Create ScheduleSlots
      const createdSlots = await Promise.all(
        slots.map((slot: SlotConfig, i: number) =>
          tx.scheduleSlot.create({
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
        )
      )

      // Build slot id map: slotIndex (sorted position) → DB slot id
      // IMPORTANT: must use the same sort as generateScheduleJobs — timezone-aware UTC via localToUtc()
      // Using server local time here caused wrong scheduleSlotId assignments on Render (UTC server)
      const slotIdByIndex: Record<number, string> = {}
      const sortedSlotIndices = [...slots.keys()].sort((a, b) => {
        const ta = localToUtc(slots[a].scheduledDate, slots[a].startTime, tz).getTime()
        const tb = localToUtc(slots[b].scheduledDate, slots[b].startTime, tz).getTime()
        return ta - tb
      })
      // sortedSlotIndices[i] = original slot array index that lands at sorted position i
      // createdSlots[originalIndex] = the DB slot for that original position
      sortedSlotIndices.forEach((originalIndex, sortedPosition) => {
        slotIdByIndex[sortedPosition] = createdSlots[originalIndex].id
      })

      // 3. Create ScheduledEmail records
      const emailMsgSetId = (job: typeof jobs[number]) => job.messageSetId

      const emails = await Promise.all(
        jobs.map(job =>
          tx.scheduledEmail.create({
            data: {
              clientId,
              groupId: groupId || null,
              inboxId: job.inboxId,
              recipientId: job.recipientId,
              messageSetId: emailMsgSetId(job),
              scheduledAt: new Date(job.scheduledAt),
              status: 'Scheduled',
              schedulePlanId: plan.id,
              scheduleSlotId: slotIdByIndex[job.slotIndex] || null,
            },
          })
        )
      )

      // 4. Log activity
      await tx.activityLog.create({
        data: {
          message: `Schedule plan "${planName.trim()}" created: ${slots.length} slot(s), ${emails.length} email(s) queued`,
          level: 'info',
        },
      })

      return { plan, slots: createdSlots, emails }
    })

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
