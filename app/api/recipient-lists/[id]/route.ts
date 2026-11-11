import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

type Params = { params: Promise<{ id: string }> }

/** GET /api/recipient-lists/:id — single list with recipients */
export async function GET(_req: Request, { params }: Params) {
  const { id } = await params
  try {
    const list = await prisma.recipientList.findUnique({
      where: { id },
      include: {
        recipients: { orderBy: { createdAt: 'asc' } },
        _count: { select: { recipients: true } },
      },
    })
    if (!list) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json(list)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

/** PUT /api/recipient-lists/:id — rename / update description */
export async function PUT(req: Request, { params }: Params) {
  const { id } = await params
  try {
    const { name, description } = await req.json()
    if (!name?.trim()) return NextResponse.json({ error: 'name is required' }, { status: 400 })
    const list = await prisma.recipientList.update({
      where: { id },
      data: { name: name.trim(), description: description?.trim() || null },
    })
    return NextResponse.json(list)
  } catch (e: unknown) {
    if ((e as { code?: string }).code === 'P2002')
      return NextResponse.json({ error: 'A list with that name already exists' }, { status: 409 })
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

/** DELETE /api/recipient-lists/:id — delete list (recipients become unassigned, NOT deleted) */
export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params
  try {
    const list = await prisma.recipientList.findUnique({ where: { id } })
    if (!list) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    // Unassign recipients first (don't delete them)
    await prisma.recipient.updateMany({
      where: { recipientListId: id },
      data: { recipientListId: null },
    })
    await prisma.recipientList.delete({ where: { id } })
    await prisma.activityLog.create({
      data: { message: `Recipient list deleted: ${list.name}`, level: 'warning', category: 'user_action' },
    })
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

