import * as XLSX from 'xlsx'
import { localToUtc, validateSlot } from './scheduleEngine'

export interface ParsedCampaign {
  planName: string
  clientName: string
  groupName: string
  timezone: string
}

export interface ParsedContentItem {
  contentId: string
  name: string
  subject: string
  body: string
  replyTo: string | null
}

export interface ParsedRecipientEntry {
  email: string
  name: string | null
}

export interface ParsedRecipientSet {
  setId: string
  name: string
  recipients: ParsedRecipientEntry[]
}

export interface ParsedInboxMapping {
  email: string
  recipientSetIds: string[]
  recipientCount: number
  scheduledCount: number
  contentId: string
  contentName: string
  slotBreakdown: { date: string; startTime: string; count: number }[]
}

export interface ParsedScheduleSlot {
  scheduledDate: string
  startTime: string
  emailsPerInbox: number
  intervalMinutes: number
  totalScheduled: number
}

export interface QuickLaunchParseResult {
  valid: boolean
  errors: string[]
  warnings: string[]
  campaign: ParsedCampaign | null
  contents: ParsedContentItem[]
  recipientLists: Array<{
    setId: string
    name: string
    count: number
    recipients: ParsedRecipientEntry[]
  }>
  inboxes: ParsedInboxMapping[]
  slots: ParsedScheduleSlot[]
  totalEmails: number
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

function normHeader(val: unknown): string {
  return String(val ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
}

function cellStr(val: unknown): string {
  if (val === null || val === undefined) return ''
  return String(val).trim()
}

function findSheet(wb: XLSX.WorkBook, targetName: string): XLSX.WorkSheet | null {
  const targetLower = targetName.toLowerCase()
  const matched = wb.SheetNames.find(n => n.trim().toLowerCase() === targetLower)
  return matched ? wb.Sheets[matched] : null
}

function sheetToGrid(ws: XLSX.WorkSheet): unknown[][] {
  return XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', raw: true })
}

function parseExcelDate(raw: unknown): string {
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    const y = raw.getFullYear()
    const m = String(raw.getMonth() + 1).padStart(2, '0')
    const d = String(raw.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  if (typeof raw === 'number' && raw > 1) {
    const parsed = XLSX.SSF.parse_date_code(raw)
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`
    }
  }
  const s = cellStr(raw)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const d = new Date(s)
  if (!isNaN(d.getTime()) && s.length >= 6) {
    const y = d.getFullYear()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${y}-${m}-${day}`
  }
  return ''
}

function parseExcelTime(raw: unknown): string {
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return `${String(raw.getHours()).padStart(2, '0')}:${String(raw.getMinutes()).padStart(2, '0')}`
  }
  if (typeof raw === 'number' && raw >= 0) {
    const fraction = raw % 1
    const totalMinutes = Math.round(fraction * 24 * 60)
    const hh = Math.floor(totalMinutes / 60) % 24
    const mm = totalMinutes % 60
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
  }
  const s = cellStr(raw)
  const ampm = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i)
  if (ampm) {
    let hh = parseInt(ampm[1], 10)
    const mm = parseInt(ampm[2], 10)
    const meridiem = ampm[3].toUpperCase()
    if (meridiem === 'PM' && hh < 12) hh += 12
    if (meridiem === 'AM' && hh === 12) hh = 0
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
    }
  }
  const hhmm = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
  if (hhmm) {
    const hh = parseInt(hhmm[1], 10)
    const mm = parseInt(hhmm[2], 10)
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
    }
  }
  return ''
}

function parseRecipientsSheet(
  grid: unknown[][],
  errors: string[],
  warnings: string[]
): Map<string, ParsedRecipientSet> {
  const sets = new Map<string, ParsedRecipientSet>()
  if (grid.length < 2) {
    errors.push('Recipients sheet must have header rows and at least one recipient row.')
    return sets
  }

  const row0Norm = (grid[0] || []).map(normHeader)
  const isLegacy4Col =
    row0Norm.includes('recipient_set_id') ||
    row0Norm.includes('set_id') ||
    (row0Norm.includes('email') && row0Norm.includes('list_name'))

  if (isLegacy4Col) {
    const setIdCol = row0Norm.findIndex(h => h === 'recipient_set_id' || h === 'set_id')
    const listNameCol = row0Norm.findIndex(h => h === 'list_name' || h === 'list')
    const emailCol = row0Norm.findIndex(h => h === 'email' || h === 'emails')
    const nameCol = row0Norm.findIndex(h => h === 'name' || h === 'first_name' || h === 'firstname')

    if (emailCol === -1) {
      errors.push('Recipients sheet (4-column format) is missing an "email" column.')
      return sets
    }

    let lastSetId = ''
    let lastListName = ''
    const seenBySet = new Map<string, Set<string>>()

    for (let r = 1; r < grid.length; r++) {
      const row = grid[r] || []
      const rawSetId = setIdCol >= 0 ? cellStr(row[setIdCol]) : ''
      const rawListName = listNameCol >= 0 ? cellStr(row[listNameCol]) : ''
      const rawEmail = cellStr(row[emailCol]).toLowerCase()
      const rawName = nameCol >= 0 ? cellStr(row[nameCol]) : ''

      if (!rawSetId && !rawListName && !rawEmail && !rawName) continue

      const effectiveSetId = rawSetId || lastSetId || 'REC-1'
      const effectiveListName = rawListName || (rawSetId ? rawSetId : lastListName || effectiveSetId)

      if (rawSetId) lastSetId = rawSetId
      if (rawListName) lastListName = rawListName
      else if (rawSetId) lastListName = effectiveListName

      if (!rawEmail) {
        errors.push(`Recipients row ${r + 1}: missing email address.`)
        continue
      }
      if (!isValidEmail(rawEmail)) {
        errors.push(`Recipients row ${r + 1}: invalid email "${rawEmail}".`)
        continue
      }

      if (!sets.has(effectiveSetId)) {
        sets.set(effectiveSetId, { setId: effectiveSetId, name: effectiveListName, recipients: [] })
        seenBySet.set(effectiveSetId, new Set())
      } else if (rawListName && sets.get(effectiveSetId)!.name !== rawListName) {
        warnings.push(
          `Recipients row ${r + 1}: set "${effectiveSetId}" has conflicting list name "${rawListName}"; keeping "${sets.get(effectiveSetId)!.name}".`
        )
      }

      const seen = seenBySet.get(effectiveSetId)!
      if (seen.has(rawEmail)) {
        errors.push(`Recipients row ${r + 1}: duplicate email "${rawEmail}" in set "${effectiveSetId}".`)
        continue
      }
      seen.add(rawEmail)
      sets.get(effectiveSetId)!.recipients.push({ email: rawEmail, name: rawName || null })
    }

    return sets
  }

  // 2-column-per-set layout:
  // Row 0: Set ID | List Name | Set ID | List Name ...
  // Row 1: name   | email     | name   | email ... (or email | name)
  // Row 2+: data rows
  if (grid.length < 3) {
    errors.push('Recipients sheet (2-column-per-set format) requires Row 1 (Set ID | List Name), Row 2 (name | email), and Row 3+ recipients.')
    return sets
  }

  const row0 = grid[0] || []
  const row1 = grid[1] || []
  const maxCols = Math.max(row0.length, row1.length)

  interface SetColPair {
    setId: string
    listName: string
    emailCol: number
    nameCol: number
    seen: Set<string>
  }
  const pairs: SetColPair[] = []

  for (let c = 0; c < maxCols; c += 2) {
    const setId = cellStr(row0[c])
    const listName = cellStr(row0[c + 1]) || setId
    if (!setId && !cellStr(row0[c + 1])) continue
    if (!setId) {
      errors.push(`Recipients column ${c + 1}: missing Set ID in Row 1 for list "${listName}".`)
      continue
    }
    if (sets.has(setId)) {
      errors.push(`Recipients sheet: duplicate Set ID "${setId}" in Row 1.`)
      continue
    }

    const h1 = normHeader(row1[c])
    const h2 = normHeader(row1[c + 1])
    let emailCol = c + 1
    let nameCol = c

    if ((h1 === 'email' || h1 === 'emails') && (h2 === 'name' || h2 === 'first_name' || h2 === 'firstname' || h2 === '')) {
      emailCol = c
      nameCol = c + 1
    } else if ((h2 === 'email' || h2 === 'emails') && (h1 === 'name' || h1 === 'first_name' || h1 === 'firstname' || h1 === '')) {
      nameCol = c
      emailCol = c + 1
    } else if (h1 !== 'email' && h1 !== 'emails' && h2 !== 'email' && h2 !== 'emails') {
      errors.push(`Recipients set "${setId}" (Row 2): expected "name" and "email" column headers.`)
      continue
    }

    sets.set(setId, { setId, name: listName, recipients: [] })
    pairs.push({ setId, listName, emailCol, nameCol, seen: new Set() })
  }

  if (pairs.length === 0 && errors.length === 0) {
    errors.push('Recipients sheet has no recipient sets defined in Row 1.')
    return sets
  }

  for (let r = 2; r < grid.length; r++) {
    const row = grid[r] || []
    for (const pair of pairs) {
      const rawEmail = cellStr(row[pair.emailCol]).toLowerCase()
      const rawName = cellStr(row[pair.nameCol])
      if (!rawEmail && !rawName) continue
      if (!rawEmail) {
        errors.push(`Recipients set "${pair.setId}" row ${r + 1}: missing email for "${rawName}".`)
        continue
      }
      if (!isValidEmail(rawEmail)) {
        errors.push(`Recipients set "${pair.setId}" row ${r + 1}: invalid email "${rawEmail}".`)
        continue
      }
      if (pair.seen.has(rawEmail)) {
        errors.push(`Recipients set "${pair.setId}" row ${r + 1}: duplicate email "${rawEmail}".`)
        continue
      }
      pair.seen.add(rawEmail)
      sets.get(pair.setId)!.recipients.push({ email: rawEmail, name: rawName || null })
    }
  }

  return sets
}

/**
 * Parses and validates the 5-sheet Quick Launch .xlsx workbook.
 */
export function parseQuickLaunchWorkbook(input: ArrayBuffer | Buffer): QuickLaunchParseResult {
  const errors: string[] = []
  const warnings: string[] = []

  const wb = XLSX.read(input, { type: input instanceof ArrayBuffer ? 'array' : 'buffer', cellDates: true })

  const wsCampaign = findSheet(wb, 'Campaign')
  const wsInboxes = findSheet(wb, 'Inboxes')
  const wsRecipients = findSheet(wb, 'Recipients')
  const wsContent = findSheet(wb, 'Content')
  const wsSchedule = findSheet(wb, 'Schedule')

  if (!wsCampaign) errors.push('Missing required sheet: "Campaign"')
  if (!wsInboxes) errors.push('Missing required sheet: "Inboxes"')
  if (!wsRecipients) errors.push('Missing required sheet: "Recipients"')
  if (!wsContent) errors.push('Missing required sheet: "Content"')
  if (!wsSchedule) errors.push('Missing required sheet: "Schedule"')

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      warnings,
      campaign: null,
      contents: [],
      recipientLists: [],
      inboxes: [],
      slots: [],
      totalEmails: 0,
    }
  }

  // ── 1. Campaign sheet ───────────────────────────────────────────────────────
  let campaign: ParsedCampaign | null = null
  const campGrid = sheetToGrid(wsCampaign!)
  if (campGrid.length < 2) {
    errors.push('Campaign sheet must have a header row and 1 campaign data row.')
  } else {
    const ch = (campGrid[0] || []).map(normHeader)
    const idxPlan = ch.indexOf('plan_name')
    const idxClient = ch.indexOf('client_name')
    const idxGroup = ch.indexOf('group_name')
    const idxTz = ch.indexOf('timezone')

    if (idxPlan === -1 || idxClient === -1 || idxGroup === -1) {
      errors.push('Campaign sheet must include headers: plan_name, client_name, group_name (and optional timezone).')
    } else {
      const dataRows = campGrid.slice(1).filter(r => r.some(cell => cellStr(cell) !== ''))
      if (dataRows.length === 0) {
        errors.push('Campaign sheet has no data row.')
      } else {
        if (dataRows.length > 1) {
          warnings.push(`Campaign sheet has ${dataRows.length} rows; using the first row.`)
        }
        const row = dataRows[0]
        const planName = cellStr(row[idxPlan])
        const clientName = cellStr(row[idxClient])
        const groupName = cellStr(row[idxGroup])
        const timezone = (idxTz >= 0 ? cellStr(row[idxTz]) : '') || 'Asia/Kolkata'

        if (!planName) errors.push('Campaign: plan_name is required.')
        if (!clientName) errors.push('Campaign: client_name is required.')
        if (!groupName) errors.push('Campaign: group_name is required.')

        try {
          new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date())
        } catch {
          errors.push(`Campaign: invalid timezone "${timezone}".`)
        }

        campaign = { planName, clientName, groupName, timezone }
      }
    }
  }

  // ── 2. Content sheet ────────────────────────────────────────────────────────
  const contents: ParsedContentItem[] = []
  const contentMap = new Map<string, ParsedContentItem>()
  const contentGrid = sheetToGrid(wsContent!)
  if (contentGrid.length < 2) {
    errors.push('Content sheet must have a header row and at least 1 content template.')
  } else {
    const h = (contentGrid[0] || []).map(normHeader)
    const idxId = h.indexOf('content_id')
    const idxName = h.indexOf('name')
    const idxSubj = h.indexOf('subject')
    const idxBody = h.indexOf('body')
    const idxReply = h.indexOf('reply_to')

    if (idxId === -1 || idxName === -1 || idxSubj === -1 || idxBody === -1) {
      errors.push('Content sheet must include headers: content_id, name, subject, body (and optional reply_to).')
    } else {
      for (let r = 1; r < contentGrid.length; r++) {
        const row = contentGrid[r] || []
        if (!row.some(c => cellStr(c) !== '')) continue
        const contentId = cellStr(row[idxId])
        const name = cellStr(row[idxName])
        const subject = cellStr(row[idxSubj])
        const body = cellStr(row[idxBody])
        const replyTo = idxReply >= 0 ? cellStr(row[idxReply]) : ''

        if (!contentId) {
          errors.push(`Content row ${r + 1}: content_id is required.`)
          continue
        }
        if (contentMap.has(contentId)) {
          errors.push(`Content row ${r + 1}: duplicate content_id "${contentId}".`)
          continue
        }
        if (!name) errors.push(`Content "${contentId}": name is required.`)
        if (!subject) errors.push(`Content "${contentId}": subject is required.`)
        if (!body) errors.push(`Content "${contentId}": body is required.`)
        if (replyTo && !isValidEmail(replyTo)) {
          errors.push(`Content "${contentId}": invalid reply_to email "${replyTo}".`)
        }

        const item: ParsedContentItem = {
          contentId,
          name,
          subject,
          body,
          replyTo: replyTo || null,
        }
        contentMap.set(contentId, item)
        contents.push(item)
      }
      if (contents.length === 0) {
        errors.push('Content sheet has no content rows.')
      }
    }
  }

  // ── 3. Recipients sheet ─────────────────────────────────────────────────────
  const recipientSetsMap = parseRecipientsSheet(sheetToGrid(wsRecipients!), errors, warnings)
  for (const [setId, setObj] of recipientSetsMap.entries()) {
    if (setObj.recipients.length === 0) {
      errors.push(`Recipient set "${setId}" (${setObj.name}) has 0 valid recipients.`)
    }
  }
  if (recipientSetsMap.size === 0) {
    errors.push('Recipients sheet must define at least 1 recipient set.')
  }

  // ── 4. Inboxes sheet ────────────────────────────────────────────────────────
  interface RawInboxRow {
    email: string
    recipientSetIds: string[]
    contentId: string
    contentName: string
  }
  const rawInboxes: RawInboxRow[] = []
  const seenInboxes = new Set<string>()
  const onlySetId = recipientSetsMap.size === 1 ? Array.from(recipientSetsMap.keys())[0] : null
  const onlyContent = contents.length === 1 ? contents[0] : null

  const inboxGrid = sheetToGrid(wsInboxes!)
  if (inboxGrid.length < 2) {
    errors.push('Inboxes sheet must have a header row and at least 1 inbox row.')
  } else {
    const h = (inboxGrid[0] || []).map(normHeader)
    const idxEmail = h.findIndex(col => col === 'email' || col === 'inbox_email')
    const idxSetIds = h.findIndex(col => col === 'recipient_set_id' || col === 'recipient_set_ids' || col === 'set_id')
    const idxContentId = h.findIndex(col => col === 'content_id')

    if (idxEmail === -1) {
      errors.push('Inboxes sheet must include an "email" column.')
    } else {
      for (let r = 1; r < inboxGrid.length; r++) {
        const row = inboxGrid[r] || []
        if (!row.some(c => cellStr(c) !== '')) continue
        const email = cellStr(row[idxEmail]).toLowerCase()
        if (!email || !isValidEmail(email)) {
          errors.push(`Inboxes row ${r + 1}: invalid inbox email "${email}".`)
          continue
        }
        if (seenInboxes.has(email)) {
          errors.push(`Inboxes row ${r + 1}: duplicate inbox "${email}".`)
          continue
        }
        seenInboxes.add(email)

        const rawSets = idxSetIds >= 0 ? cellStr(row[idxSetIds]) : ''
        let recipientSetIds = rawSets
          ? rawSets.split(/[,;]+/).map(s => s.trim()).filter(Boolean)
          : []
        if (recipientSetIds.length === 0) {
          if (onlySetId) {
            recipientSetIds = [onlySetId]
          } else {
            errors.push(`Inboxes row ${r + 1} (${email}): recipient_set_id is required when multiple recipient sets exist.`)
          }
        }
        // Validate set references
        const missingSets = recipientSetIds.filter(sid => !recipientSetsMap.has(sid))
        if (missingSets.length > 0) {
          errors.push(`Inboxes row ${r + 1} (${email}): unknown recipient_set_id(s): ${missingSets.join(', ')}.`)
        }
        recipientSetIds = [...new Set(recipientSetIds)]

        let contentId = idxContentId >= 0 ? cellStr(row[idxContentId]) : ''
        if (!contentId) {
          if (onlyContent) {
            contentId = onlyContent.contentId
          } else {
            errors.push(`Inboxes row ${r + 1} (${email}): content_id is required when multiple content templates exist.`)
          }
        } else if (!contentMap.has(contentId)) {
          errors.push(`Inboxes row ${r + 1} (${email}): unknown content_id "${contentId}".`)
        }

        const matchedContent = contentMap.get(contentId)
        rawInboxes.push({
          email,
          recipientSetIds,
          contentId,
          contentName: matchedContent?.name || contentId,
        })
      }
      if (rawInboxes.length === 0) {
        errors.push('Inboxes sheet has no valid inbox rows.')
      }
    }
  }

  // ── 5. Schedule sheet ───────────────────────────────────────────────────────
  const tz = campaign?.timezone || 'Asia/Kolkata'
  interface RawSlot {
    scheduledDate: string
    startTime: string
    emailsPerInbox: number
    intervalMinutes: number
  }
  const rawSlots: RawSlot[] = []
  const schedGrid = sheetToGrid(wsSchedule!)
  if (schedGrid.length < 2) {
    errors.push('Schedule sheet must have a header row and at least 1 schedule slot.')
  } else {
    const h = (schedGrid[0] || []).map(normHeader)
    const idxDate = h.indexOf('date')
    const idxTime = h.indexOf('start_time')
    const idxCount = h.indexOf('emails_per_inbox')
    const idxInterval = h.indexOf('interval_minutes')

    if (idxDate === -1 || idxTime === -1 || idxCount === -1) {
      errors.push('Schedule sheet must include headers: date, start_time, emails_per_inbox (and optional interval_minutes).')
    } else {
      for (let r = 1; r < schedGrid.length; r++) {
        const row = schedGrid[r] || []
        if (!row.some(c => cellStr(c) !== '')) continue
        const scheduledDate = parseExcelDate(row[idxDate])
        const startTime = parseExcelTime(row[idxTime])
        const emailsPerInbox = Number(row[idxCount])
        const intervalMinutes = idxInterval >= 0 && cellStr(row[idxInterval]) !== '' ? Number(row[idxInterval]) : 5

        if (!scheduledDate) {
          errors.push(`Schedule row ${r + 1}: invalid date "${cellStr(row[idxDate])}". Use YYYY-MM-DD.`)
          continue
        }
        if (!startTime) {
          errors.push(`Schedule row ${r + 1}: invalid start_time "${cellStr(row[idxTime])}". Use HH:MM (24h).`)
          continue
        }
        if (!Number.isFinite(emailsPerInbox) || emailsPerInbox < 1) {
          errors.push(`Schedule row ${r + 1}: emails_per_inbox must be at least 1.`)
          continue
        }
        if (!Number.isFinite(intervalMinutes) || intervalMinutes < 0) {
          errors.push(`Schedule row ${r + 1}: interval_minutes must be 0 or greater.`)
          continue
        }

        const slotErrs = validateSlot(
          { scheduledDate, startTime, emailCount: emailsPerInbox, intervalMinutes },
          tz
        )
        for (const err of slotErrs) {
          errors.push(`Schedule row ${r + 1} (${scheduledDate} ${startTime}): ${err}`)
        }

        rawSlots.push({
          scheduledDate,
          startTime,
          emailsPerInbox: Math.floor(emailsPerInbox),
          intervalMinutes: Math.floor(intervalMinutes),
        })
      }
      if (rawSlots.length === 0) {
        errors.push('Schedule sheet has no valid schedule rows.')
      }
    }
  }

  // Sort slots chronologically
  const sortedSlots = [...rawSlots].sort((a, b) => {
    try {
      return (
        localToUtc(a.scheduledDate, a.startTime, tz).getTime() -
        localToUtc(b.scheduledDate, b.startTime, tz).getTime()
      )
    } catch {
      return 0
    }
  })

  // ── 6. Chronological simulation per inbox ───────────────────────────────────
  const slotTotals = sortedSlots.map(() => 0)
  const inboxes: ParsedInboxMapping[] = rawInboxes.map(ix => {
    // Unique recipients across mapped sets for this inbox
    const uniqueEmails = new Set<string>()
    for (const sid of ix.recipientSetIds) {
      const setObj = recipientSetsMap.get(sid)
      if (setObj) {
        for (const rec of setObj.recipients) {
          uniqueEmails.add(rec.email)
        }
      }
    }
    const recipientCount = uniqueEmails.size
    let remaining = recipientCount
    let scheduledCount = 0
    const slotBreakdown: { date: string; startTime: string; count: number }[] = []

    sortedSlots.forEach((slot, sIdx) => {
      const take = Math.min(slot.emailsPerInbox, remaining)
      if (take > 0) {
        remaining -= take
        scheduledCount += take
        slotTotals[sIdx] += take
      }
      slotBreakdown.push({ date: slot.scheduledDate, startTime: slot.startTime, count: take })
    })

    if (recipientCount > scheduledCount && sortedSlots.length > 0) {
      warnings.push(
        `Inbox "${ix.email}" has ${recipientCount} mapped recipient(s), but Schedule slots only cover ${scheduledCount}. Add more slots or increase emails_per_inbox.`
      )
    }

    return {
      email: ix.email,
      recipientSetIds: ix.recipientSetIds,
      recipientCount,
      scheduledCount,
      contentId: ix.contentId,
      contentName: ix.contentName,
      slotBreakdown,
    }
  })

  const slots: ParsedScheduleSlot[] = sortedSlots.map((s, idx) => ({
    ...s,
    totalScheduled: slotTotals[idx] ?? 0,
  }))

  const totalEmails = inboxes.reduce((sum, ix) => sum + ix.scheduledCount, 0)

  const recipientLists = Array.from(recipientSetsMap.values()).map(s => ({
    setId: s.setId,
    name: s.name,
    count: s.recipients.length,
    recipients: s.recipients,
  }))

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    campaign,
    contents,
    recipientLists,
    inboxes,
    slots,
    totalEmails,
  }
}
