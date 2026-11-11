import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const listId = searchParams.get('listId')
    const recipients = await prisma.recipient.findMany({
      where: listId ? { recipientListId: listId } : undefined,
      include: {
        client: { select: { name: true } },
        recipientList: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'asc' },
    })
    return NextResponse.json(recipients)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { email, name, recipientListId, groupLabel } = body
    if (!email) return NextResponse.json({ error: 'email is required' }, { status: 400 })
    const recipient = await prisma.recipient.create({
      data: {
        email,
        name: name || null,
        recipientListId: recipientListId || null,
        groupLabel: groupLabel || null,
        status: 'active',
      },
    })
    return NextResponse.json(recipient, { status: 201 })
  } catch (e: unknown) {
    if ((e as { code?: string }).code === 'P2002')
      return NextResponse.json({ error: 'Recipient already exists' }, { status: 409 })
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
