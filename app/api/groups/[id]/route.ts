import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const body = await req.json()
    const group = await prisma.group.update({ where: { id }, data: body })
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
