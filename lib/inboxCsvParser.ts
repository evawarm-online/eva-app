const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function parseCsvLine(line: string): string[] {
  const result: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if ((ch === ',' || ch === ';') && !inQuotes) {
      result.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  result.push(current.trim())
  return result
}

/**
 * Extracts unique lowercased email addresses from CSV text.
 * Supports an explicit email column header or one-email-per-line / multi-column CSV without headers.
 */
export function extractEmailsFromCsv(text: string): string[] {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  if (lines.length === 0) return []

  const firstCols = parseCsvLine(lines[0]).map(c => c.replace(/^"|"$/g, '').trim().toLowerCase())
  const emailColIdx = firstCols.findIndex(h =>
    ['email', 'emails', 'e-mail', 'inbox', 'inboxes', 'sender', 'mail'].includes(h)
  )

  const seen = new Set<string>()
  const collected: string[] = []
  const startRow = emailColIdx >= 0 ? 1 : 0

  for (let r = startRow; r < lines.length; r++) {
    const cols = parseCsvLine(lines[r])
    const candidates = emailColIdx >= 0 ? [cols[emailColIdx] || ''] : cols
    for (const rawCell of candidates) {
      const clean = rawCell.replace(/^"|"$/g, '').trim().toLowerCase()
      if (EMAIL_REGEX.test(clean) && !seen.has(clean)) {
        seen.add(clean)
        collected.push(clean)
      }
    }
  }

  return collected
}
