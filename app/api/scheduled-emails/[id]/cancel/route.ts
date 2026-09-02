import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const email = await prisma.scheduledEmail.findUnique({ where: { id } })
    if (!email) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    if (email.status === 'Sent') return NextResponse.json({ error: 'Cannot cancel a sent email' }, { status: 400 })
    if (email.status === 'Cancelled') return NextResponse.json({ error: 'Already cancelled' }, { status: 400 })

    const updated = await prisma.scheduledEmail.update({
      where: { id },
      data: { status: 'Cancelled' },
    })
    await prisma.activityLog.create({ data: { message: `Cancelled scheduled email ${id}`, level: 'info' } })
    return NextResponse.json(updated)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
