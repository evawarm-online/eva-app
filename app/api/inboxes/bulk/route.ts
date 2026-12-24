import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

/**
 * POST /api/inboxes/bulk
 * Body: { inboxes: Array<{ email, clientId, groupId?, provider?, isDemo? }> }
 * Creates multiple inboxes in one transaction, skipping duplicates.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { inboxes, teamMemberId: defaultTeamMemberId, defaultMessageSetId: defaultMsgSetId } = body as {
      teamMemberId?: string | null
      defaultMessageSetId?: string | null
      inboxes: Array<{
        email: string
        clientId: string
        groupId?: string
        teamMemberId?: string | null
        defaultMessageSetId?: string | null
        provider?: string
        isDemo?: boolean
      }>
    }

    if (!Array.isArray(inboxes) || inboxes.length === 0) {
      return NextResponse.json({ error: 'No inboxes provided' }, { status: 400 })
    }
    if (inboxes.length > 200) {
      return NextResponse.json({ error: 'Max 200 inboxes per bulk import' }, { status: 400 })
    }

    // Validate each row
    const invalid = inboxes.filter(i => !i.email || !i.clientId)
    if (invalid.length > 0) {
      return NextResponse.json({
        error: `${invalid.length} row(s) missing email or clientId`,
      }, { status: 400 })
    }

    let created = 0
    let skipped = 0
    const errors: string[] = []

    // Insert one by one so duplicates are skipped (not transactional on purpose)
    for (const inbox of inboxes) {
      try {
        const provider = inbox.provider || 'demo'
        const connectionStatus = provider === 'demo' ? 'demo_connected' : 'disconnected'
        const now = new Date()
        await prisma.inbox.create({
          data: {
            email: inbox.email.trim().toLowerCase(),
            clientId: inbox.clientId,
            groupId: inbox.groupId || null,
            teamMemberId: inbox.teamMemberId ?? defaultTeamMemberId ?? null,
            defaultMessageSetId: inbox.defaultMessageSetId ?? defaultMsgSetId ?? null,
            provider,
            connectionStatus,
            isDemo: inbox.isDemo ?? provider === 'demo',
            connectedAt: connectionStatus === 'demo_connected' ? now : null,
            lastChecked: now,
          },
        })
        created++
      } catch (e: unknown) {
        if ((e as { code?: string }).code === 'P2002') {
          skipped++ // duplicate — already exists
        } else {
          errors.push(`${inbox.email}: ${String(e)}`)
        }
      }
    }

    await prisma.activityLog.create({
      data: {
        message: `Bulk inbox import: ${created} created, ${skipped} skipped, ${errors.length} errors`,
        level: errors.length > 0 ? 'warn' : 'info',
      },
    })

    return NextResponse.json({ created, skipped, errors }, { status: 201 })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
