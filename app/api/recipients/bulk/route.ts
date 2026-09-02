import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

// Validate email format
function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { emails, clientId, groupLabel } = body

    if (!Array.isArray(emails) || emails.length === 0) {
      return NextResponse.json({ error: 'emails array is required' }, { status: 400 })
    }

    const results = { created: 0, skipped: 0, invalid: [] as string[], errors: [] as string[] }

    for (const rawEmail of emails) {
      const email = String(rawEmail).trim().toLowerCase()
      if (!isValidEmail(email)) {
        results.invalid.push(email)
        continue
      }
      try {
        await prisma.recipient.create({
          data: { email, clientId: clientId || null, groupLabel: groupLabel || null, status: 'active' },
        })
        results.created++
      } catch (e: unknown) {
        if ((e as { code?: string }).code === 'P2002') {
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
