import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const body = await req.json()
    const recipient = await prisma.recipient.update({ where: { id }, data: body })
    return NextResponse.json(recipient)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    // Cancel any scheduled (unsent) emails for this recipient before deleting
    await prisma.scheduledEmail.updateMany({
      where: { recipientId: id, status: { in: ['Scheduled', 'Processing'] } },
      data: { status: 'Cancelled' },
    })
    await prisma.recipient.delete({ where: { id } })
    await prisma.activityLog.create({ data: { message: `Recipient ${id} deleted`, level: 'info' } })
    return NextResponse.json({ ok: true })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
