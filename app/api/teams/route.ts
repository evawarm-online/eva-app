import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { sanitizeInbox } from '@/lib/inboxHelpers'

/**
 * GET /api/teams
 * Returns all team members with sanitized assigned inboxes and summary counts.
 */
export async function GET() {
  try {
    const members = await prisma.teamMember.findMany({
      include: {
        inboxes: {
          include: {
            group: { select: { name: true } },
            defaultMessageSet: { select: { id: true, name: true, subject: true } },
          },
          orderBy: { email: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    })

    const result = members.map(m => ({
      ...m,
      inboxes: m.inboxes.map(ix => sanitizeInbox(ix)),
    }))

    return NextResponse.json(result)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

/**
 * POST /api/teams
 * Creates a team member and optionally assigns inboxes by ID.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { name, email, role, status = 'active', inboxIds } = body as {
      name?: string
      email?: string | null
      role?: string | null
      status?: string
      inboxIds?: string[]
    }

    if (!name?.trim()) {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 })
    }

    const member = await prisma.teamMember.create({
      data: {
        name: name.trim(),
        email: email?.trim() || null,
        role: role?.trim() || null,
        status: status === 'inactive' ? 'inactive' : 'active',
      },
    })

    if (Array.isArray(inboxIds) && inboxIds.length > 0) {
      await prisma.inbox.updateMany({
        where: { id: { in: inboxIds } },
        data: { teamMemberId: member.id },
      })
    }

    await prisma.activityLog.create({
      data: {
        message: `Team member created: ${member.name}${Array.isArray(inboxIds) && inboxIds.length ? ` (${inboxIds.length} inbox(es) assigned)` : ''}`,
        level: 'info',
        category: 'user_action',
      },
    })

    const created = await prisma.teamMember.findUnique({
      where: { id: member.id },
      include: {
        inboxes: {
          include: {
            group: { select: { name: true } },
            defaultMessageSet: { select: { id: true, name: true, subject: true } },
          },
          orderBy: { email: 'asc' },
        },
      },
    })

    return NextResponse.json(
      created ? { ...created, inboxes: created.inboxes.map(ix => sanitizeInbox(ix)) } : member,
      { status: 201 }
    )
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
