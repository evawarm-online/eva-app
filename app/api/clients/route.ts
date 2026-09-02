import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET() {
  try {
    const clients = await prisma.client.findMany({
      include: {
        _count: { select: { groups: true } },
        groups: {
          include: { _count: { select: { inboxes: true } } }
        }
      },
      orderBy: { createdAt: 'asc' },
    })
    return NextResponse.json(clients)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { name, code, status = 'active' } = body
    if (!name || !code) return NextResponse.json({ error: 'name and code are required' }, { status: 400 })
    const client = await prisma.client.create({ data: { name, code, status } })
    await prisma.activityLog.create({ data: { message: `Client created: ${name}`, level: 'info' } })
    return NextResponse.json(client, { status: 201 })
  } catch (e: unknown) {
    if ((e as { code?: string }).code === 'P2002') return NextResponse.json({ error: 'Client code already exists' }, { status: 409 })
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
