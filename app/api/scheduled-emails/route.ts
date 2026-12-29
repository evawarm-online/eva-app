import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url)
    const clientId      = searchParams.get('clientId')
    const status        = searchParams.get('status')
    const date          = searchParams.get('date')
    const archiveMonth  = searchParams.get('archiveMonth') // e.g. "2026-09"
    const senderSearch    = searchParams.get('sender')?.trim()    // inbox email search
    const recipientSearch = searchParams.get('recipient')?.trim() // recipient email search
    const planSearch      = searchParams.get('plan')?.trim()      // plan name search
    const schedulePlanId  = searchParams.get('schedulePlanId')?.trim()
    const inboxId         = searchParams.get('inboxId')?.trim()
    const listId          = searchParams.get('listId')?.trim()    // recipient list filter
    const page  = parseInt(searchParams.get('page')  || '1')
    const limit = parseInt(searchParams.get('limit') || '50')

    const where: Record<string, unknown> = {}
    if (clientId)       where.clientId       = clientId
    if (status)         where.status         = status
    if (schedulePlanId) where.schedulePlanId = schedulePlanId
    if (inboxId)        where.inboxId        = inboxId

    // Sender / recipient / plan filters use nested relation filters
    if (senderSearch)    where.inbox       = { email: { contains: senderSearch,    mode: 'insensitive' } }
    if (recipientSearch) where.recipient   = { email: { contains: recipientSearch, mode: 'insensitive' } }
    if (planSearch && !schedulePlanId) where.schedulePlan = { name: { contains: planSearch, mode: 'insensitive' } }
    if (listId)          where.recipient   = { recipientListId: listId }

    if (archiveMonth) {
      const [year, month] = archiveMonth.split('-').map(Number)
      const start = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0))
      const end   = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999))
      where.scheduledAt = { gte: start, lte: end }
    } else if (date) {
      // Explicit UTC boundaries so Render (UTC server) doesn't shift the day
      const start = new Date(date + 'T00:00:00.000Z')
      const end   = new Date(date + 'T23:59:59.999Z')
      where.scheduledAt = { gte: start, lte: end }
    }

    // When a specific sender/recipient/plan is selected, also return per-status counts
    // so the UI can show the summary boxes without a second request
    const [total, emails, statusCounts] = await Promise.all([
      prisma.scheduledEmail.count({ where }),
      prisma.scheduledEmail.findMany({
        where,
        // No generatedBody: it is large, and the detail view loads it by id
        select: {
          id: true, clientId: true, groupId: true, inboxId: true, recipientId: true, messageSetId: true,
          scheduledAt: true, status: true, attempts: true, sentAt: true, openedAt: true, openCount: true,
          errorMessage: true, schedulePlanId: true, scheduleSlotId: true, createdAt: true, updatedAt: true,
          inbox:        { select: { id: true, email: true, connectionStatus: true, provider: true } },
          recipient:    { select: { email: true, name: true, recipientList: { select: { id: true, name: true, description: true } } } },
          messageSet:   { select: { name: true, subject: true } },
          group:        { select: { name: true } },
          schedulePlan: { select: { id: true, name: true } },
        },
        orderBy: { scheduledAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      // Per-status counts scoped to current filters (excluding the status filter itself)
    // Uses separate count() calls because groupBy() doesn't support relation where filters
    (async () => {
      const statuses = ['Scheduled', 'Processing', 'Sent', 'Failed', 'Cancelled']
      // Build a where without the status key so we count across all statuses
      const whereBase = { ...where } as Record<string, unknown>
      delete whereBase.status
      const counts = await Promise.all(
        statuses.map(s =>
          prisma.scheduledEmail.count({ where: { ...(whereBase as Prisma.ScheduledEmailWhereInput), status: s } })
        )
      )
      return Object.fromEntries(statuses.map((s, i) => [s, counts[i]]))
    })(),
    ])

    return NextResponse.json({ total, page, limit, emails, statusCounts })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
