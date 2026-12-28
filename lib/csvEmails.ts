// Shared CSV helpers for the "Upload CSV" cards (sender groups, schedule senders, recipient lists).

export const EMAIL_RE = /^[^\s@,;"']+@[^\s@,;"']+\.[^\s@,;"']+$/

const EMAIL_HEADERS = ['email', 'emails', 'email address', 'e-mail', 'inbox', 'inboxes', 'sender', 'sender email', 'sender emails']
const NAME_HEADERS = ['name', 'first name', 'firstname', 'first_name', 'full name', 'full_name']

export interface CsvEmailEntry { email: string; name: string }

/** Splits one CSV line; handles quotes and comma, semicolon or tab separators. */
export function parseCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++ } else quoted = false
      } else cur += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',' || ch === ';' || ch === '\t') { out.push(cur.trim()); cur = '' }
    else cur += ch
  }
  out.push(cur.trim())
  return out
}

/**
 * Reads emails (and an optional name column) from a CSV with an "Email" header,
 * or from a header-less file whose first row is already an email.
 * Emails are lower-cased and de-duplicated, keeping the first name seen.
 */
export function parseEmailCsv(text: string): { entries: CsvEmailEntry[]; error?: string } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  if (lines.length === 0) return { entries: [], error: 'CSV file is empty' }
  const headers = parseCsvLine(lines[0]).map(h => h.toLowerCase())
  let emailCol = headers.findIndex(h => EMAIL_HEADERS.includes(h))
  let nameCol = headers.findIndex(h => NAME_HEADERS.includes(h))
  let rows = lines.slice(1)
  if (emailCol === -1) {
    emailCol = parseCsvLine(lines[0]).findIndex(c => EMAIL_RE.test(c))
    if (emailCol === -1) return { entries: [], error: 'CSV must have an "Email" column' }
    nameCol = -1
    rows = lines
  }
  const byEmail = new Map<string, CsvEmailEntry>()
  for (const line of rows) {
    const cols = parseCsvLine(line)
    const email = (cols[emailCol] || '').toLowerCase()
    if (!EMAIL_RE.test(email) || byEmail.has(email)) continue
    byEmail.set(email, { email, name: nameCol >= 0 ? (cols[nameCol] || '') : '' })
  }
  if (byEmail.size === 0) return { entries: [], error: 'No valid email rows found in CSV' }
  return { entries: [...byEmail.values()] }
}
