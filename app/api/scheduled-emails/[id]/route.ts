import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const email = await prisma.scheduledEmail.findUnique({
      where: { id },
      include: {
        inbox: { select: { email: true } },
        recipient: { select: { email: true, name: true } },
        messageSet: true,
        group: { select: { name: true } },
      },
    })
    if (!email) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json(email)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
