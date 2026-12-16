import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { validateAuthorizationAttestation } from '@/lib/recipientListAuth'

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

type Params = { params: Promise<{ id: string }> }

/**
 * GET /api/recipient-lists/:id/recipients
 * Returns all recipients in this list with optional ?search= filter
 */
export async function GET(req: Request, { params }: Params) {
  const { id } = await params
  const { searchParams } = new URL(req.url)
  const search = searchParams.get('search') || ''
  try {
    const recipients = await prisma.recipient.findMany({
      where: {
        recipientListId: id,
        ...(search
          ? {
              OR: [
                { email: { contains: search, mode: 'insensitive' } },
                { name: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'asc' },
    })
    return NextResponse.json(recipients)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

/**
 * POST /api/recipient-lists/:id/recipients
 * Add recipients to this list.
 * Body: { entries: [{email, name?}] }
 * Deduplicates by email within the list.
 */
export async function POST(req: Request, { params }: Params) {
  const { id } = await params
  try {
    const list = await prisma.recipientList.findUnique({ where: { id } })
    if (!list) return NextResponse.json({ error: 'List not found' }, { status: 404 })

    const body = await req.json()
    const attestation = validateAuthorizationAttestation(body)
    if (!attestation.ok) {
      return NextResponse.json({ error: attestation.error }, { status: 400 })
    }

    type Entry = { email: string; name?: string }
    let entries: Entry[] = []

    if (Array.isArray(body.entries)) {
      entries = body.entries
    } else if (Array.isArray(body.emails)) {
      entries = body.emails.map((e: string) => ({ email: String(e) }))
    } else {
      return NextResponse.json({ error: 'entries or emails array is required' }, { status: 400 })
    }

    const results = { created: 0, assigned: 0, skipped: 0, invalid: [] as string[] }

    for (const entry of entries) {
      const email = String(entry.email || '').trim().toLowerCase()
      if (!isValidEmail(email)) {
        results.invalid.push(email || '(empty)')
        continue
      }
      const name = (entry.name || '').trim() || null

      // Upsert: if recipient exists, assign to this list; otherwise create
      const existing = await prisma.recipient.findUnique({ where: { email } })
      if (existing) {
        if (existing.recipientListId === id) {
          results.skipped++
        } else {
          await prisma.recipient.update({
            where: { id: existing.id },
            data: { recipientListId: id, ...(name && !existing.name ? { name } : {}) },
          })
          results.assigned++
        }
      } else {
        await prisma.recipient.create({
          data: { email, name, recipientListId: id, status: 'active' },
        })
        results.created++
      }
    }

    const now = new Date()
    await prisma.recipientList.update({
      where: { id },
      data: {
        authorizationConfirmed: true,
        authorizedClientName: attestation.clientName,
        authorizedBy: attestation.authorizedBy,
        authorizationTimestamp: now,
      },
    })

    await prisma.activityLog.create({
      data: {
        message: `Added to list "${list.name}": ${results.created} new, ${results.assigned} assigned (authorized by ${attestation.authorizedBy} for ${attestation.clientName})`,
        level: 'info', category: 'user_action',
      },
    })

    return NextResponse.json(results, { status: 201 })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

