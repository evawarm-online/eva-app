import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const clientId = searchParams.get('clientId')
    const status = searchParams.get('status')
    const date = searchParams.get('date')
    const archiveMonth = searchParams.get('archiveMonth') // e.g. "2026-09"
    const sortScheduledFirst = searchParams.get('sortScheduledFirst') === '1'
    const page = parseInt(searchParams.get('page') || '1')
    const limit = parseInt(searchParams.get('limit') || '50')

    const where: Record<string, unknown> = {}
    if (clientId) where.clientId = clientId
    if (status) where.status = status

    if (archiveMonth) {
      // Archive mode: filter by month (whole month, UTC boundaries)
      const [year, month] = archiveMonth.split('-').map(Number)
      const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0))
      const end = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999)) // last day of month
      where.scheduledAt = { gte: start, lte: end }
    } else if (date) {
      // Use explicit UTC boundaries so server timezone (UTC on Render) does not
      // shift the day window for users in UTC+ timezones like IST.
      const start = new Date(date + 'T00:00:00.000Z')
      const end   = new Date(date + 'T23:59:59.999Z')
      where.scheduledAt = { gte: start, lte: end }
    }

    // When sortScheduledFirst=1, sort Scheduled/Processing to top, then by scheduledAt asc
    // Prisma doesn't support conditional orderBy, so we fetch and sort in JS for this mode.
    // For normal mode, just sort by scheduledAt asc.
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
        orderBy: { scheduledAt: 'asc' },
        skip: sortScheduledFirst ? 0 : (page - 1) * limit,
        take: sortScheduledFirst ? undefined : limit,
      }),
    ])

    let result = emails
    if (sortScheduledFirst) {
      // Sort: Scheduled/Processing first (by scheduledAt asc), then everything else
      const statusOrder: Record<string, number> = { Scheduled: 0, Processing: 1, Failed: 2, Sent: 3, Cancelled: 4 }
      result = [...emails].sort((a, b) => {
        const ao = statusOrder[a.status] ?? 5
        const bo = statusOrder[b.status] ?? 5
        if (ao !== bo) return ao - bo
        return new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
      })
      // Apply pagination after sort
      result = result.slice((page - 1) * limit, page * limit)
    }

    return NextResponse.json({ total, page, limit, emails: result })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
