import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { resolveInboxMessageSetId, type InlineContentInput } from '@/lib/inboxHelpers'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const inbox = await prisma.inbox.findUnique({
      where: { id },
      include: {
        group: { select: { name: true } },
        teamMember: { select: { id: true, name: true, role: true } },
        defaultMessageSet: { select: { id: true, name: true, subject: true, replyTo: true, message: true } },
      },
    })
    if (!inbox) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json(inbox)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const existing = await prisma.inbox.findUnique({ where: { id } })
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const body = await req.json()
    const {
      email,
      clientId,
      groupId,
      teamMemberId,
      provider,
      isDemo,
      status,
      signature,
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
      provider?: string
      isDemo?: boolean
      status?: string
      signature?: string | null
    } & InlineContentInput

    let resolvedMessageSetId: string | null | undefined = undefined
    if (contentMode !== undefined || defaultMessageSetId !== undefined) {
      try {
        resolvedMessageSetId = await resolveInboxMessageSetId(
          prisma,
          existing.email,
          existing.defaultMessageSetId,
          { contentMode, defaultMessageSetId, contentSubject, contentReplyTo, contentMessage }
        )
      } catch (contentErr) {
        return NextResponse.json({ error: contentErr instanceof Error ? contentErr.message : String(contentErr) }, { status: 400 })
      }
    }

    const inbox = await prisma.inbox.update({
      where: { id },
      data: {
        ...(email !== undefined ? { email: email.trim().toLowerCase() } : {}),
        ...(clientId !== undefined ? { clientId } : {}),
        ...(groupId !== undefined ? { groupId: groupId || null } : {}),
        ...(teamMemberId !== undefined ? { teamMemberId: teamMemberId || null } : {}),
        ...(provider !== undefined ? { provider } : {}),
        ...(isDemo !== undefined ? { isDemo } : {}),
        ...(status !== undefined ? { status } : {}),
        ...(signature !== undefined ? { signature: signature ?? '' } : {}),
        ...(resolvedMessageSetId !== undefined ? { defaultMessageSetId: resolvedMessageSetId } : {}),
      },
      include: {
        group: { select: { name: true } },
        teamMember: { select: { id: true, name: true, role: true } },
        defaultMessageSet: { select: { id: true, name: true, subject: true, replyTo: true, message: true } },
      },
    })
    return NextResponse.json(inbox)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const { searchParams } = new URL(req.url)
    const force = searchParams.get('force') === 'true'

    // Count associated scheduled emails by status
    const counts = await prisma.scheduledEmail.groupBy({
      by: ['status'],
      where: { inboxId: id },
      _count: true,
    })

    const activeCount = counts
      .filter(c => c.status === 'Scheduled' || c.status === 'Processing')
      .reduce((sum, c) => sum + c._count, 0)

    const totalCount = counts.reduce((sum, c) => sum + c._count, 0)

    // Block if active emails exist and not force-deleting
    if (activeCount > 0 && !force) {
      return NextResponse.json({
        error: `Cannot delete: ${activeCount} email(s) are still Scheduled or Processing. Cancel them first, or confirm force delete.`,
        activeCount,
        totalCount,
      }, { status: 409 })
    }

    // Delete associated scheduled emails first (Supabase FK constraint), then inbox.
    // Sequential plain calls instead of $transaction([]) — PgBouncer-compatible.
    await prisma.scheduledEmail.deleteMany({ where: { inboxId: id } })
    await prisma.inbox.delete({ where: { id } })

    await prisma.activityLog.create({
      data: {
        message: `Inbox deleted (${totalCount} associated email record(s) also removed)`,
        level: 'warn',
      },
    })

    return NextResponse.json({ ok: true, deletedEmails: totalCount })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
