import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { generateScheduleJobs, validateSlot, detectConflicts, type SlotConfig, type SendMode } from '@/lib/scheduleEngine'
import {
  findUnauthorizedListNames,
  findUnauthorizedListNamesForRecipients,
  formatUnauthorizedListsError,
} from '@/lib/recipientListAuth'

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const {
      clientId,
      groupId,
      inboxIds,
      recipientIds,       // legacy: array of explicit recipient IDs
      recipientListIds,   // new: array of RecipientList IDs (resolved server-side, de-duped)
      messageSetId,
      timezone,
      sendMode,
      slots,
      // Legacy single-slot format (backward compat)
      startDate,
      startTime,
      intervalMinutes,
      count,
    } = body
    const mode: SendMode = sendMode === 'broadcast' ? 'broadcast' : 'roundrobin'

    const effectiveMessageSetId = messageSetId || '__inbox__'

    if (!clientId) return NextResponse.json({ error: 'Client is required' }, { status: 400 })
    if (!groupId) return NextResponse.json({ error: 'Group is required' }, { status: 400 })
    if (!inboxIds?.length) return NextResponse.json({ error: 'At least one sender inbox is required' }, { status: 400 })

    // Validate message set (unless using per-inbox assigned content)
    let msgSet: { name: string; subject: string; message: string } | null = null
    if (effectiveMessageSetId !== '__inbox__') {
      msgSet = await prisma.messageSet.findUnique({ where: { id: effectiveMessageSetId } })
      if (!msgSet) return NextResponse.json({ error: 'Message set not found' }, { status: 404 })
      if (!msgSet.subject) return NextResponse.json({ error: 'Message set has no subject' }, { status: 400 })
      if (!msgSet.message) return NextResponse.json({ error: 'Message set has no body' }, { status: 400 })
    }

    // Validate inboxes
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
    let resolvedIds: string[] = Array.isArray(recipientIds) ? recipientIds : []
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
      resolvedIds = [...new Set([...resolvedIds, ...listRecipients.map(r => r.id)])]
    }
    if (!resolvedIds.length) {
      return NextResponse.json({ error: 'At least one recipient is required (select a recipient list)' }, { status: 400 })
    }

    const unauthorizedFromIds = await findUnauthorizedListNamesForRecipients(prisma, resolvedIds)
    if (unauthorizedFromIds.length > 0) {
      return NextResponse.json(
        { error: formatUnauthorizedListsError(unauthorizedFromIds, 'schedule') },
        { status: 400 }
      )
    }

    const recipients = await prisma.recipient.findMany({ where: { id: { in: resolvedIds } } })
    const inactiveRecipients = recipients.filter(r => r.status !== 'active')
    if (inactiveRecipients.length > 0) {
      return NextResponse.json({
        error: `Cannot schedule: ${inactiveRecipients.map(r => r.email).join(', ')} are inactive.`
      }, { status: 400 })
    }

    const tz = timezone || 'Asia/Kolkata'

    // Multi-slot path
    if (slots && Array.isArray(slots) && slots.length > 0) {
      const slotErrors: Record<number, string[]> = {}
      slots.forEach((slot: SlotConfig, i: number) => {
        const errs = validateSlot(slot, tz)
        if (errs.length) slotErrors[i] = errs
      })
      if (Object.keys(slotErrors).length > 0) {
        return NextResponse.json({ error: 'Slot validation failed', slotErrors }, { status: 400 })
      }

      const conflicts = detectConflicts(slots)
      const inboxEntries = inboxes.map(i => ({ id: i.id, email: i.email, defaultMessageSetId: i.defaultMessageSetId }))
      const recipientEntries = recipients.map(r => ({ id: r.id, email: r.email }))
      const jobs = generateScheduleJobs(slots, inboxEntries, recipientEntries, effectiveMessageSetId, tz, mode)

      if (jobs.length === 0) {
        return NextResponse.json({ error: 'No email jobs were generated. Check slot email counts.' }, { status: 400 })
      }

      const usedMsgSetIds = [...new Set(jobs.map(j => j.messageSetId).filter(Boolean))]
      const msgSets = await prisma.messageSet.findMany({ where: { id: { in: usedMsgSetIds } } })
      const msgSetMap = Object.fromEntries(msgSets.map(m => [m.id, m]))

      const preview = jobs.map(j => ({
        ...j,
        messageSetName: msgSetMap[j.messageSetId]?.name ?? '—',
        messageSetSubject: msgSetMap[j.messageSetId]?.subject ?? '—',
      }))

      const dates = jobs.map(j => j.scheduledAt).sort()

      return NextResponse.json({
        preview,
        messageSet: msgSet ? { name: msgSet.name, subject: msgSet.subject } : { name: 'Per-Inbox Content', subject: 'Assigned per inbox' },
        totalCount: jobs.length,
        totalSlots: slots.length,
        firstScheduled: dates[0],
        lastScheduled: dates[dates.length - 1],
        conflicts,
        intervalMinutes: 0,
        sendMode: mode,
      })
    }

    // Legacy single-slot path
    if (!startDate || !startTime) {
      return NextResponse.json({ error: 'Date and time are required' }, { status: 400 })
    }

    const legacySlot: SlotConfig = {
      scheduledDate: startDate,
      startTime,
      emailCount: Math.min(count || resolvedIds.length, resolvedIds.length),
      intervalMinutes: intervalMinutes || 0,
    }

    const inboxEntries = inboxes.map(i => ({ id: i.id, email: i.email, defaultMessageSetId: i.defaultMessageSetId }))
    const recipientEntries = recipients.map(r => ({ id: r.id, email: r.email }))
    const jobs = generateScheduleJobs([legacySlot], inboxEntries, recipientEntries, effectiveMessageSetId, tz, mode)

    const usedMsgSetIds = [...new Set(jobs.map(j => j.messageSetId).filter(Boolean))]
    const msgSets = await prisma.messageSet.findMany({ where: { id: { in: usedMsgSetIds } } })
    const msgSetMap = Object.fromEntries(msgSets.map(m => [m.id, m]))

    const preview = jobs.map(j => ({
      ...j,
      messageSetName: msgSetMap[j.messageSetId]?.name ?? msgSet?.name ?? '—',
      messageSetSubject: msgSetMap[j.messageSetId]?.subject ?? msgSet?.subject ?? '—',
    }))

    return NextResponse.json({
      preview,
      messageSet: msgSet ? { name: msgSet.name, subject: msgSet.subject } : { name: 'Per-Inbox Content', subject: 'Assigned per inbox' },
      totalCount: jobs.length,
      totalSlots: 1,
      firstScheduled: jobs[0]?.scheduledAt,
      lastScheduled: jobs[jobs.length - 1]?.scheduledAt,
      conflicts: [],
      intervalMinutes: intervalMinutes || 5,
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
