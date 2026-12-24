import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

// POST /api/inboxes/:id/disconnect
// Clears OAuth tokens and marks inbox as disconnected
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const inbox = await prisma.inbox.findUnique({ where: { id } })
    if (!inbox) return NextResponse.json({ error: 'Inbox not found' }, { status: 404 })

    await prisma.inbox.update({
      where: { id },
      data: {
        oauthTokenJson: null,
        connectionStatus: 'disconnected',
        connectedAt: null,
        lastChecked: new Date(),
      },
    })

    await prisma.activityLog.create({
      data: {
        message: `Gmail disconnected (manual): ${inbox.email}`,
        level: 'info',
        category: 'user_action',
      },
    })

    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
