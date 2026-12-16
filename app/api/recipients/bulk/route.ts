import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { validateAuthorizationAttestation } from '@/lib/recipientListAuth'

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { recipientListId, groupLabel } = body

    // Enforce authorization attestation when bulk-uploading into a recipient list
    let attestationData: { clientName: string; authorizedBy: string } | null = null
    if (recipientListId) {
      const targetList = await prisma.recipientList.findUnique({ where: { id: recipientListId } })
      if (!targetList) {
        return NextResponse.json({ error: 'Recipient list not found' }, { status: 404 })
      }
      const attestation = validateAuthorizationAttestation(body)
      if (!attestation.ok) {
        return NextResponse.json({ error: attestation.error }, { status: 400 })
      }
      attestationData = { clientName: attestation.clientName, authorizedBy: attestation.authorizedBy }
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
            recipientListId: recipientListId || null,
            groupLabel: groupLabel || null,
            status: 'active',
          },
        })
        results.created++
      } catch (e: unknown) {
        if ((e as { code?: string }).code === 'P2002') {
          if (name) {
            try {
              await prisma.recipient.updateMany({ where: { email, name: null }, data: { name } })
            } catch { /* ignore */ }
          }
          if (recipientListId) {
            await prisma.recipient.updateMany({
              where: { email, recipientListId: null },
              data: { recipientListId },
            })
          }
          results.skipped++
        } else {
          results.errors.push(`${email}: ${String(e)}`)
        }
      }
    }

    if (recipientListId && attestationData) {
      await prisma.recipientList.update({
        where: { id: recipientListId },
        data: {
          authorizationConfirmed: true,
          authorizedClientName: attestationData.clientName,
          authorizedBy: attestationData.authorizedBy,
          authorizationTimestamp: new Date(),
        },
      })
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
