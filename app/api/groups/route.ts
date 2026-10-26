import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const clientId = searchParams.get('clientId')
    const includeInboxes = searchParams.get('includeInboxes') === 'true'
    const groups = await prisma.group.findMany({
      where: clientId ? { clientId } : undefined,
      include: {
        client: { select: { name: true } },
        _count: { select: { inboxes: true } },
        ...(includeInboxes
          ? { inboxes: { select: { id: true, email: true, status: true, connectionStatus: true, isDemo: true } } }
          : {}),
      },
      orderBy: { name: 'asc' },
    })
    return NextResponse.json(groups)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { name, clientId } = body
    if (!name || !clientId) return NextResponse.json({ error: 'name and clientId are required' }, { status: 400 })
    const group = await prisma.group.create({ data: { name, clientId } })
    await prisma.activityLog.create({ data: { message: `Group created: ${name}`, level: 'info' } })
    return NextResponse.json(group, { status: 201 })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
