import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const body = await req.json()
    const { name, inboxIds } = body as { name?: string; inboxIds?: string[] }

    const existing = await prisma.group.findUnique({ where: { id } })
    if (!existing) return NextResponse.json({ error: 'Group not found' }, { status: 404 })

    const group = name !== undefined
      ? await prisma.group.update({ where: { id }, data: { name: name.trim() } })
      : existing

    if (Array.isArray(inboxIds)) {
      await prisma.inbox.updateMany({
        where: { groupId: id, ...(inboxIds.length > 0 ? { id: { notIn: inboxIds } } : {}) },
        data: { groupId: null },
      })
      if (inboxIds.length > 0) {
        await prisma.inbox.updateMany({
          where: { id: { in: inboxIds }, clientId: group.clientId },
          data: { groupId: id },
        })
      }
    }

    return NextResponse.json(group)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    // Unassign inboxes from this group first to avoid FK issues
    await prisma.inbox.updateMany({ where: { groupId: id }, data: { groupId: null } })
    const group = await prisma.group.delete({ where: { id } })
    await prisma.activityLog.create({ data: { message: `Group deleted: ${group.name}`, level: 'info' } })
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
