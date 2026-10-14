import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const clientId = searchParams.get('clientId')
    const groupId = searchParams.get('groupId')
    const inboxes = await prisma.inbox.findMany({
      where: {
        ...(clientId ? { clientId } : {}),
        ...(groupId ? { groupId } : {}),
      },
      include: {
        group: { select: { name: true } },
      },
      orderBy: { createdAt: 'asc' },
    })
    return NextResponse.json(inboxes)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { email, clientId, groupId, provider = 'demo', isDemo = false } = body
    if (!email || !clientId) return NextResponse.json({ error: 'email and clientId are required' }, { status: 400 })
    const connectionStatus = provider === 'demo' ? 'demo_connected' : 'disconnected'
    const inbox = await prisma.inbox.create({
      data: { email, clientId, groupId: groupId || null, provider, connectionStatus, isDemo, lastChecked: new Date() },
    })
    await prisma.activityLog.create({
      data: {
        message: `Inbox added: ${email} (provider: ${provider})`,
        level: 'info',
        category: 'user_action',
      },
    })
    return NextResponse.json(inbox, { status: 201 })
  } catch (e: unknown) {
    if ((e as { code?: string }).code === 'P2002') return NextResponse.json({ error: 'Inbox already exists' }, { status: 409 })
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
