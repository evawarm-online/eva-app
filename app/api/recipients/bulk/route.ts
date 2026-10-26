import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

// Validate email format
function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { clientId, groupLabel } = body

    // Support two input shapes:
    //   { entries: [{email, name}, ...] }  — new format (from bulk add with CSV names)
    //   { emails: ['a@b.com', ...] }       — legacy format (plain email list)
    type Entry = { email: string; name?: string }
    let entries: Entry[] = []

    if (Array.isArray(body.entries)) {
      entries = body.entries
    } else if (Array.isArray(body.emails)) {
      entries = body.emails.map((e: string) => ({ email: String(e) }))
    } else {
      return NextResponse.json({ error: 'entries or emails array is required' }, { status: 400 })
    }

    if (entries.length === 0) {
      return NextResponse.json({ error: 'No entries provided' }, { status: 400 })
    }

    const results = { created: 0, skipped: 0, invalid: [] as string[], errors: [] as string[] }

    for (const entry of entries) {
      const email = String(entry.email || '').trim().toLowerCase()
      if (!isValidEmail(email)) {
        results.invalid.push(email || '(empty)')
        continue
      }
      const name = (entry.name || '').trim() || null
      try {
        await prisma.recipient.create({
          data: {
            email,
            name,
            clientId: clientId || null,
            groupLabel: groupLabel || null,
            status: 'active',
          },
        })
        results.created++
      } catch (e: unknown) {
        if ((e as { code?: string }).code === 'P2002') {
          // Email already exists — update name if provided and name is currently null
          if (name) {
            try {
              await prisma.recipient.updateMany({
                where: { email, name: null },
                data: { name },
              })
            } catch { /* ignore */ }
          }
          results.skipped++
        } else {
          results.errors.push(`${email}: ${String(e)}`)
        }
      }
    }

    if (results.created > 0) {
      await prisma.activityLog.create({
        data: { message: `Bulk added ${results.created} recipients`, level: 'info' },
      })
    }

    return NextResponse.json(results, { status: 201 })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
