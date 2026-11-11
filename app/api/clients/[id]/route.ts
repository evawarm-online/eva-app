import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const client = await prisma.client.findUnique({
      where: { id },
      include: { groups: { include: { inboxes: true } }, recipients: true },
    })
    if (!client) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json(client)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const body = await req.json()
    const client = await prisma.client.update({ where: { id }, data: body })
    await prisma.activityLog.create({ data: { message: `Client updated: ${client.name}`, level: 'info' } })
    return NextResponse.json(client)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const client = await prisma.client.findUnique({ where: { id }, select: { name: true } })
    await prisma.client.delete({ where: { id } })
    await prisma.activityLog.create({ data: { message: `Client deleted: ${client?.name ?? id}`, level: 'warning' } })
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
