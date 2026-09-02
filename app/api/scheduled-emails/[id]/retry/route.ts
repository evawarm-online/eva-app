import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const email = await prisma.scheduledEmail.findUnique({ where: { id } })
    if (!email) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    if (email.status !== 'Failed') {
      return NextResponse.json({ error: 'Only failed emails can be retried' }, { status: 400 })
    }

    const updated = await prisma.scheduledEmail.update({
      where: { id },
      data: {
        status: 'Scheduled',
        errorMessage: null,
        scheduledAt: new Date(), // retry immediately
      },
    })
    await prisma.activityLog.create({ data: { message: `Retrying email ${id}`, level: 'info' } })
    return NextResponse.json(updated)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
