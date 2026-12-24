import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { resolveInboxMessageSetId, type InlineContentInput } from '@/lib/inboxHelpers'

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const clientId = searchParams.get('clientId')
    const groupId = searchParams.get('groupId')
    const teamMemberId = searchParams.get('teamMemberId')
    const inboxes = await prisma.inbox.findMany({
      where: {
        ...(clientId ? { clientId } : {}),
        ...(groupId ? { groupId } : {}),
        ...(teamMemberId === '__unassigned__' ? { teamMemberId: null } : teamMemberId ? { teamMemberId } : {}),
      },
      include: {
        group: { select: { name: true } },
        teamMember: { select: { id: true, name: true, role: true } },
        defaultMessageSet: { select: { id: true, name: true, subject: true, replyTo: true, message: true } },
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
    const {
      email,
      clientId,
      groupId,
      teamMemberId,
      signature,
      provider = 'demo',
      isDemo = false,
      defaultMessageSetId,
      contentMode,
      contentSubject,
      contentReplyTo,
      contentMessage,
    } = body as {
      email?: string
      clientId?: string
      groupId?: string | null
      teamMemberId?: string | null
      signature?: string | null
      provider?: string
      isDemo?: boolean
    } & InlineContentInput

    if (!email || !clientId) return NextResponse.json({ error: 'email and clientId are required' }, { status: 400 })
    const cleanEmail = email.trim().toLowerCase()

    let resolvedMessageSetId: string | null = null
    try {
      resolvedMessageSetId = await resolveInboxMessageSetId(prisma, cleanEmail, null, {
        contentMode,
        defaultMessageSetId,
        contentSubject,
        contentReplyTo,
        contentMessage,
      })
    } catch (contentErr) {
      return NextResponse.json({ error: contentErr instanceof Error ? contentErr.message : String(contentErr) }, { status: 400 })
    }

    const connectionStatus = provider === 'demo' ? 'demo_connected' : 'disconnected'
    const now = new Date()
    const inbox = await prisma.inbox.create({
      data: {
        email: cleanEmail,
        clientId,
        groupId: groupId || null,
        teamMemberId: teamMemberId || null,
        defaultMessageSetId: resolvedMessageSetId,
        signature: signature ?? '',
        provider,
        connectionStatus,
        isDemo,
        connectedAt: connectionStatus === 'demo_connected' ? now : null,
        lastChecked: now,
      },
      include: {
        group: { select: { name: true } },
        teamMember: { select: { id: true, name: true, role: true } },
        defaultMessageSet: { select: { id: true, name: true, subject: true, replyTo: true, message: true } },
      },
    })
    await prisma.activityLog.create({
      data: {
        message: `Inbox added: ${cleanEmail} (provider: ${provider})`,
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
