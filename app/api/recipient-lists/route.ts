import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

/** GET /api/recipient-lists — all lists with recipient count */
export async function GET() {
  try {
    const lists = await prisma.recipientList.findMany({
      include: {
        _count: { select: { recipients: true } },
      },
      orderBy: { name: 'asc' },
    })
    return NextResponse.json(lists)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

/** POST /api/recipient-lists — create a new list */
export async function POST(req: Request) {
  try {
    const { name, description } = await req.json()
    if (!name?.trim()) return NextResponse.json({ error: 'name is required' }, { status: 400 })
    const list = await prisma.recipientList.create({
      data: { name: name.trim(), description: description?.trim() || null },
    })
    await prisma.activityLog.create({
      data: { message: `Recipient list created: ${list.name}`, level: 'info', category: 'user_action' },
    })
    return NextResponse.json(list, { status: 201 })
  } catch (e: unknown) {
    if ((e as { code?: string }).code === 'P2002')
      return NextResponse.json({ error: 'A list with that name already exists' }, { status: 409 })
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

