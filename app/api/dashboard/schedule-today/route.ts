import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET() {
  try {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const tomorrow = new Date(today)
    tomorrow.setDate(tomorrow.getDate() + 1)

    const schedule = await prisma.scheduledEmail.findMany({
      where: {
        scheduledAt: { gte: today, lt: tomorrow },
      },
      include: {
        inbox: { select: { email: true } },
        recipient: { select: { email: true, name: true } },
        messageSet: { select: { subject: true } },
        group: { select: { name: true } },
      },
      orderBy: { scheduledAt: 'asc' },
      take: 50,
    })

    return NextResponse.json(schedule)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
