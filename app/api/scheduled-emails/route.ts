import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const clientId = searchParams.get('clientId')
    const status = searchParams.get('status')
    const date = searchParams.get('date')
    const archiveMonth = searchParams.get('archiveMonth') // e.g. "2026-09"
    const page = parseInt(searchParams.get('page') || '1')
    const limit = parseInt(searchParams.get('limit') || '50')

    const where: Record<string, unknown> = {}
    if (clientId) where.clientId = clientId
    if (status) where.status = status

    if (archiveMonth) {
      const [year, month] = archiveMonth.split('-').map(Number)
      const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0))
      const end = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999))
      where.scheduledAt = { gte: start, lte: end }
    } else if (date) {
      // Explicit UTC boundaries so Render (UTC server) doesn't shift the day
      const start = new Date(date + 'T00:00:00.000Z')
      const end   = new Date(date + 'T23:59:59.999Z')
      where.scheduledAt = { gte: start, lte: end }
    }

    const [total, emails] = await Promise.all([
      prisma.scheduledEmail.count({ where }),
      prisma.scheduledEmail.findMany({
        where,
        include: {
          inbox: { select: { email: true } },
          recipient: { select: { email: true, name: true } },
          messageSet: { select: { name: true, subject: true } },
          group: { select: { name: true } },
          schedulePlan: { select: { name: true } },
        },
        orderBy: { scheduledAt: 'desc' }, // newest scheduled date first, oldest last
        skip: (page - 1) * limit,
        take: limit,
      }),
    ])

    return NextResponse.json({ total, page, limit, emails })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
