/**
 * scheduleEngine.ts
 * -----------------
 * Pure, side-effect-free schedule generation engine.
 * Converts a list of ScheduleSlots + plan-level selections
 * into concrete PreviewJob records with exact UTC timestamps.
 *
 * No React, no Prisma, no side-effects — fully testable.
 */

export interface SlotConfig {
  slotId?: string        // undefined for unsaved/preview slots
  scheduledDate: string  // "YYYY-MM-DD"
  startTime: string      // "HH:MM"
  emailCount: number
  intervalMinutes: number
  messageSetId?: string  // undefined = inherit from plan
}

export interface InboxEntry {
  id: string
  email: string
  defaultMessageSetId?: string | null
}

export interface RecipientEntry {
  id: string
  email: string
}

export interface PreviewJob {
  slotIndex: number       // 0-based index into sorted slots array
  slotId?: string
  jobIndex: number        // global sequential index across all slots
  inboxId: string
  inboxEmail: string
  recipientId: string
  recipientEmail: string
  messageSetId: string
  scheduledAt: string     // ISO 8601 UTC string
}

/**
 * Convert a local date+time string to UTC, respecting the given IANA timezone.
 *
 * Strategy: build a Date by formatting a known UTC epoch in the target timezone
 * and then finding the offset. We use the Intl API which is available in Node 16+.
 */
export function localToUtc(date: string, time: string, timezone: string): Date {
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)

  // Build a candidate UTC date assuming no offset
  const candidate = new Date(Date.UTC(year, month - 1, day, hour, minute, 0))

  // Find what the candidate looks like in the target timezone
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })

  // Parse the formatted local time
  const parts = formatter.formatToParts(candidate)
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value ?? '0')
  const localYear = get('year')
  const localMonth = get('month')
  const localDay = get('day')
  let localHour = get('hour')
  const localMinute = get('minute')

  // Handle midnight edge case (24:00 → 0:00 next day)
  if (localHour === 24) localHour = 0

  // Compute offset = candidate_utc - local_interpretation_of_candidate_utc
  const localAsUtc = Date.UTC(localYear, localMonth - 1, localDay, localHour, localMinute, 0)
  const offsetMs = candidate.getTime() - localAsUtc

  // Correct: desired_utc = desired_local_as_utc + offset
  const desiredLocalAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0)
  return new Date(desiredLocalAsUtc + offsetMs)
}

/**
 * Main schedule generation function.
 *
 * @param slots           Array of slot configs (need not be sorted — we sort internally)
 * @param inboxes         All available sender inboxes (round-robin across entire plan)
 * @param recipients      All selected recipients (each gets exactly one email, in order)
 * @param defaultMsgSetId The plan-level selected message set (used when slot has no override)
 * @param timezone        IANA timezone string e.g. "Asia/Kolkata"
 * @returns               Array of PreviewJob, chronologically ordered
 */
/**
 * Send mode:
 *   'roundrobin' — default. Each recipient gets exactly one email from a rotating sender.
 *                  3 senders + 2 recipients = 2 emails.
 *   'broadcast'  — every sender sends to every recipient.
 *                  3 senders + 2 recipients = 6 emails (full matrix).
 */
export type SendMode = 'roundrobin' | 'broadcast'

export function generateScheduleJobs(
  slots: SlotConfig[],
  inboxes: InboxEntry[],
  recipients: RecipientEntry[],
  defaultMsgSetId: string,
  timezone: string,
  sendMode: SendMode = 'roundrobin'
): PreviewJob[] {
  if (!slots.length || !inboxes.length || !recipients.length) return []

  // Sort slots chronologically
  const sorted = [...slots].sort((a, b) => {
    const ta = localToUtc(a.scheduledDate, a.startTime, timezone).getTime()
    const tb = localToUtc(b.scheduledDate, b.startTime, timezone).getTime()
    return ta - tb
  })

  const jobs: PreviewJob[] = []

  if (sendMode === 'broadcast') {
    // ── BROADCAST MODE ────────────────────────────────────────────────────────
    // Every inbox sends to every recipient. Total = inboxes × recipients × slots.
    // Jobs are sequenced globally: inbox1→recip1, inbox1→recip2, inbox2→recip1 ...
    // Each job is spaced by intervalMinutes from the slot's start time.
    for (let si = 0; si < sorted.length; si++) {
      const slot = sorted[si]
      const msgSetId = slot.messageSetId || defaultMsgSetId
      const baseUtc = localToUtc(slot.scheduledDate, slot.startTime, timezone)
      const intervalMs = (slot.intervalMinutes || 0) * 60 * 1000
      let jobSeq = 0 // sequential index within this slot for time offset

      for (let ii = 0; ii < inboxes.length; ii++) {
        const inbox = inboxes[ii]
        const resolvedMsgSetId =
          slot.messageSetId ||
          (defaultMsgSetId === '__inbox__' ? inbox.defaultMessageSetId || '' : defaultMsgSetId)
        for (let ri = 0; ri < recipients.length; ri++) {
          const scheduledAt = new Date(baseUtc.getTime() + jobSeq * intervalMs)
          jobs.push({
            slotIndex: si,
            slotId: slot.slotId,
            jobIndex: jobs.length,
            inboxId: inbox.id,
            inboxEmail: inbox.email,
            recipientId: recipients[ri].id,
            recipientEmail: recipients[ri].email,
            messageSetId: resolvedMsgSetId,
            scheduledAt: scheduledAt.toISOString(),
          })
          jobSeq++
        }
      }
    }
    return jobs
  }

  // ── ROUND-ROBIN MODE (default) ────────────────────────────────────────────
  // Each recipient gets exactly one email from a rotating sender.
  let recipientIndex = 0
  let inboxIndex = 0

  for (let si = 0; si < sorted.length; si++) {
    const slot = sorted[si]
    const msgSetId = slot.messageSetId || defaultMsgSetId
    const baseUtc = localToUtc(slot.scheduledDate, slot.startTime, timezone)
    const intervalMs = (slot.intervalMinutes || 0) * 60 * 1000

    for (let ji = 0; ji < slot.emailCount; ji++) {
      if (recipientIndex >= recipients.length) break // all recipients covered

      const inbox = inboxes[inboxIndex % inboxes.length]
      const recipient = recipients[recipientIndex]
      const scheduledAt = new Date(baseUtc.getTime() + ji * intervalMs)
      const resolvedMsgSetId =
        slot.messageSetId ||
        (defaultMsgSetId === '__inbox__' ? inbox.defaultMessageSetId || '' : defaultMsgSetId)

      jobs.push({
        slotIndex: si,
        slotId: slot.slotId,
        jobIndex: jobs.length,
        inboxId: inbox.id,
        inboxEmail: inbox.email,
        recipientId: recipient.id,
        recipientEmail: recipient.email,
        messageSetId: resolvedMsgSetId,
        scheduledAt: scheduledAt.toISOString(),
      })

      recipientIndex++
      inboxIndex++
    }
  }

  return jobs
}

/**
 * Detect overlapping slots (same date + same time).
 * Returns pairs of slot indices that conflict.
 */
export function detectConflicts(slots: SlotConfig[]): Array<[number, number]> {
  const conflicts: Array<[number, number]> = []
  for (let i = 0; i < slots.length; i++) {
    for (let j = i + 1; j < slots.length; j++) {
      if (
        slots[i].scheduledDate === slots[j].scheduledDate &&
        slots[i].startTime === slots[j].startTime
      ) {
        conflicts.push([i, j])
      }
    }
  }
  return conflicts
}

/**
 * Validate a single slot. Returns array of error strings (empty = valid).
 */
export function validateSlot(slot: SlotConfig, timezone: string): string[] {
  const errors: string[] = []
  if (!slot.scheduledDate) errors.push('Date is required')
  if (!slot.startTime) errors.push('Start time is required')
  if (!slot.emailCount || slot.emailCount < 1) errors.push('Number of emails must be at least 1')

  if (slot.scheduledDate && slot.startTime) {
    try {
      const utc = localToUtc(slot.scheduledDate, slot.startTime, timezone)
      if (utc <= new Date()) {
        errors.push('This schedule time has already passed. Please select a future date/time.')
      }
    } catch {
      errors.push('Invalid date or time')
    }
  }

  return errors
}

/**
 * Generate date strings for every day between startDate and endDate (inclusive)
 * that falls on one of the allowed weekdays.
 *
 * @param startDate  "YYYY-MM-DD"
 * @param endDate    "YYYY-MM-DD"
 * @param weekdays   Array of 0-6 (0=Sunday, 1=Monday, ..., 6=Saturday)
 */
export function generateDateRange(
  startDate: string,
  endDate: string,
  weekdays: number[]
): string[] {
  const dates: string[] = []
  const current = new Date(startDate + 'T00:00:00Z') // explicit UTC — avoids off-by-one on Render (UTC server)
  const end = new Date(endDate + 'T00:00:00Z')

  while (current <= end) {
    if (weekdays.includes(current.getDay())) {
      const y = current.getFullYear()
      const m = String(current.getMonth() + 1).padStart(2, '0')
      const d = String(current.getDate()).padStart(2, '0')
      dates.push(`${y}-${m}-${d}`)
    }
    current.setDate(current.getDate() + 1)
  }

  return dates
}
