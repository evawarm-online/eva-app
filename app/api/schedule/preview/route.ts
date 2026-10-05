import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { generateScheduleJobs, validateSlot, detectConflicts, type SlotConfig, type SendMode } from '@/lib/scheduleEngine'

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const {
      clientId,
      groupId,
      inboxIds,
      recipientIds,
      messageSetId,
      timezone,
      sendMode,  // 'roundrobin' | 'broadcast'
      slots, // new multi-slot format: SlotConfig[]
      // Legacy single-slot format (backward compat)
      startDate,
      startTime,
      intervalMinutes,
      count,
    } = body
    const mode: SendMode = sendMode === 'broadcast' ? 'broadcast' : 'roundrobin'

    // Validation — common fields
    if (!clientId) return NextResponse.json({ error: 'Client is required' }, { status: 400 })
    if (!groupId) return NextResponse.json({ error: 'Group is required' }, { status: 400 })
    if (!inboxIds?.length) return NextResponse.json({ error: 'At least one sender inbox is required' }, { status: 400 })
    if (!recipientIds?.length) return NextResponse.json({ error: 'At least one recipient is required' }, { status: 400 })
    if (!messageSetId) return NextResponse.json({ error: 'Message set is required' }, { status: 400 })

    // Validate message set
    const msgSet = await prisma.messageSet.findUnique({ where: { id: messageSetId } })
    if (!msgSet) return NextResponse.json({ error: 'Message set not found' }, { status: 404 })
    if (!msgSet.subject) return NextResponse.json({ error: 'Message set has no subject' }, { status: 400 })
    if (!msgSet.message) return NextResponse.json({ error: 'Message set has no body' }, { status: 400 })

    // Validate inboxes
    const inboxes = await prisma.inbox.findMany({ where: { id: { in: inboxIds } } })
    const disconnected = inboxes.filter(i => i.connectionStatus === 'disconnected' || i.status !== 'active')
    if (disconnected.length > 0) {
      return NextResponse.json({
        error: `Cannot schedule: ${disconnected.map(i => i.email).join(', ')} are disconnected or inactive.`
      }, { status: 400 })
    }

    // Validate recipients
    const recipients = await prisma.recipient.findMany({ where: { id: { in: recipientIds } } })
    const inactiveRecipients = recipients.filter(r => r.status !== 'active')
    if (inactiveRecipients.length > 0) {
      return NextResponse.json({
        error: `Cannot schedule: ${inactiveRecipients.map(r => r.email).join(', ')} are inactive.`
      }, { status: 400 })
    }

    const tz = timezone || 'Asia/Kolkata'

    // Multi-slot path
    if (slots && Array.isArray(slots) && slots.length > 0) {
      // Validate all slots
      const slotErrors: Record<number, string[]> = {}
      slots.forEach((slot: SlotConfig, i: number) => {
        const errs = validateSlot(slot, tz)
        if (errs.length) slotErrors[i] = errs
      })
      if (Object.keys(slotErrors).length > 0) {
        return NextResponse.json({ error: 'Slot validation failed', slotErrors }, { status: 400 })
      }

      // Detect conflicts (warning only — not blocking)
      const conflicts = detectConflicts(slots)

      // Generate jobs
      const inboxEntries = inboxes.map(i => ({ id: i.id, email: i.email }))
      const recipientEntries = recipients.map(r => ({ id: r.id, email: r.email }))
      const jobs = generateScheduleJobs(slots, inboxEntries, recipientEntries, messageSetId, tz, mode)

      if (jobs.length === 0) {
        return NextResponse.json({ error: 'No email jobs were generated. Check slot email counts.' }, { status: 400 })
      }

      // Build preview with message set names per job
      const usedMsgSetIds = [...new Set(jobs.map(j => j.messageSetId))]
      const msgSets = await prisma.messageSet.findMany({ where: { id: { in: usedMsgSetIds } } })
      const msgSetMap = Object.fromEntries(msgSets.map(m => [m.id, m]))

      const preview = jobs.map(j => ({
        ...j,
        messageSetName: msgSetMap[j.messageSetId]?.name ?? '—',
        messageSetSubject: msgSetMap[j.messageSetId]?.subject ?? '—',
      }))

      // Summary stats
      const dates = jobs.map(j => j.scheduledAt).sort()

      return NextResponse.json({
        preview,
        messageSet: { name: msgSet.name, subject: msgSet.subject },
        totalCount: jobs.length,
        totalSlots: slots.length,
        firstScheduled: dates[0],
        lastScheduled: dates[dates.length - 1],
        conflicts,
        intervalMinutes: 0,
        sendMode: mode,
      })
    }

    // Legacy single-slot path (backward compatible)
    if (!startDate || !startTime) {
      return NextResponse.json({ error: 'Date and time are required' }, { status: 400 })
    }

    const legacySlot: SlotConfig = {
      scheduledDate: startDate,
      startTime,
      emailCount: Math.min(count || recipientIds.length, recipientIds.length),
      intervalMinutes: intervalMinutes || 0,
    }

    const inboxEntries = inboxes.map(i => ({ id: i.id, email: i.email }))
    const recipientEntries = recipients.map(r => ({ id: r.id, email: r.email }))
    const jobs = generateScheduleJobs([legacySlot], inboxEntries, recipientEntries, messageSetId, tz, mode)

    const preview = jobs.map(j => ({
      ...j,
      messageSetName: msgSet.name,
      messageSetSubject: msgSet.subject,
    }))

    return NextResponse.json({
      preview,
      messageSet: { name: msgSet.name, subject: msgSet.subject },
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
