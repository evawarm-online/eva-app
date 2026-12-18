import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { sanitizeInbox } from '@/lib/inboxHelpers'

type Params = { params: Promise<{ id: string }> }

/**
 * GET /api/teams/:id
 * Returns a single team member with sanitized assigned inboxes and client names.
 */
export async function GET(_req: Request, { params }: Params) {
  const { id } = await params
  try {
    const member = await prisma.teamMember.findUnique({
      where: { id },
      include: {
        inboxes: {
          include: {
            group: { select: { name: true } },
            defaultMessageSet: { select: { id: true, name: true, subject: true, replyTo: true, message: true } },
          },
          orderBy: { email: 'asc' },
        },
      },
    })
    if (!member) return NextResponse.json({ error: 'Team member not found' }, { status: 404 })

    const clients = await prisma.client.findMany({ select: { id: true, name: true } })
    const clientMap = Object.fromEntries(clients.map(c => [c.id, c.name]))

    return NextResponse.json({
      ...member,
      inboxes: member.inboxes.map(ix => ({
        ...sanitizeInbox(ix),
        clientName: clientMap[ix.clientId] || '—',
      })),
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

/**
 * PUT /api/teams/:id
 * Updates member metadata, syncs assigned inboxIds, or unassigns a single inbox.
 */
export async function PUT(req: Request, { params }: Params) {
  const { id } = await params
  try {
    const existing = await prisma.teamMember.findUnique({ where: { id } })
    if (!existing) return NextResponse.json({ error: 'Team member not found' }, { status: 404 })

    const body = await req.json()
    const { name, email, role, status, inboxIds, unassignInboxId } = body as {
      name?: string
      email?: string | null
      role?: string | null
      status?: string
      inboxIds?: string[]
      unassignInboxId?: string
    }

    if (unassignInboxId) {
      await prisma.inbox.updateMany({
        where: { id: unassignInboxId, teamMemberId: id },
        data: { teamMemberId: null },
      })
      await prisma.activityLog.create({
        data: {
          message: `Unassigned inbox from team member ${existing.name}`,
          level: 'info',
          category: 'user_action',
        },
      })
    } else {
      if (name !== undefined && !name.trim()) {
        return NextResponse.json({ error: 'Name is required' }, { status: 400 })
      }
      await prisma.teamMember.update({
        where: { id },
        data: {
          ...(name !== undefined ? { name: name.trim() } : {}),
          ...(email !== undefined ? { email: email?.trim() || null } : {}),
          ...(role !== undefined ? { role: role?.trim() || null } : {}),
          ...(status !== undefined ? { status: status === 'inactive' ? 'inactive' : 'active' } : {}),
        },
      })

      if (Array.isArray(inboxIds)) {
        // Sequential plain Prisma calls for PgBouncer compatibility
        await prisma.inbox.updateMany({
          where: { teamMemberId: id, id: { notIn: inboxIds } },
          data: { teamMemberId: null },
        })
        if (inboxIds.length > 0) {
          await prisma.inbox.updateMany({
            where: { id: { in: inboxIds } },
            data: { teamMemberId: id },
          })
        }
      }
    }

    const updated = await prisma.teamMember.findUnique({
      where: { id },
      include: {
        inboxes: {
          include: {
            group: { select: { name: true } },
            defaultMessageSet: { select: { id: true, name: true, subject: true, replyTo: true, message: true } },
          },
          orderBy: { email: 'asc' },
        },
      },
    })

    return NextResponse.json(
      updated ? { ...updated, inboxes: updated.inboxes.map(ix => sanitizeInbox(ix)) } : { ok: true }
    )
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

/**
 * DELETE /api/teams/:id
 * Unassigns inboxes and deletes the team member.
 */
export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params
  try {
    const member = await prisma.teamMember.findUnique({ where: { id } })
    if (!member) return NextResponse.json({ error: 'Team member not found' }, { status: 404 })

    await prisma.inbox.updateMany({
      where: { teamMemberId: id },
      data: { teamMemberId: null },
    })
    await prisma.teamMember.delete({ where: { id } })
    await prisma.activityLog.create({
      data: { message: `Team member deleted: ${member.name}`, level: 'warning', category: 'user_action' },
    })
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
