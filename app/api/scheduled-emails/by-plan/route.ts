import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { syncCompletedSchedulePlans } from '@/lib/schedulePlanSync'

// GET /api/scheduled-emails/by-plan
// Returns all SchedulePlans with per-status email counts, inboxCount, and recipientLists.
export async function GET(req: Request) {
  try {
    await syncCompletedSchedulePlans(prisma)

    const { searchParams } = new URL(req.url)
    const clientId = searchParams.get('clientId') || undefined

    const archivedParam = searchParams.get('archived')
    const archivedFilter = archivedParam === 'true' ? true : archivedParam === 'false' ? false : undefined

    const plans = await prisma.schedulePlan.findMany({
      where: {
        ...(clientId ? { clientId } : {}),
        ...(archivedFilter !== undefined ? { archived: archivedFilter } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        client: { select: { name: true } },
        group:  { select: { name: true } },
        scheduledEmails: {
          select: {
            id: true,
            status: true,
            scheduledAt: true,
            sentAt: true,
            openCount: true,
            inboxId: true,
            recipient: {
              select: {
                recipientList: {
                  select: { id: true, name: true, description: true },
                },
              },
            },
          },
        },
      },
    })

    const result = plans.map(p => {
      const em = p.scheduledEmails
      const counts = {
        Scheduled:  em.filter(e => e.status === 'Scheduled').length,
        Processing: em.filter(e => e.status === 'Processing').length,
        Sent:       em.filter(e => e.status === 'Sent').length,
        Failed:     em.filter(e => e.status === 'Failed').length,
        Cancelled:  em.filter(e => e.status === 'Cancelled').length,
        total:      em.length,
      }
      const opens     = em.filter(e => e.openCount > 0).length
      const dates     = em.map(e => e.scheduledAt.toISOString()).sort()
      const firstSlot = dates[0] ?? null
      const lastSlot  = dates[dates.length - 1] ?? null

      const inboxCount = new Set(em.map(e => e.inboxId)).size
      const listMap = new Map<string, { id: string; name: string; description: string | null }>()
      for (const e of em) {
        const rl = e.recipient?.recipientList
        if (rl && !listMap.has(rl.id)) {
          listMap.set(rl.id, { id: rl.id, name: rl.name, description: rl.description })
        }
      }

      return {
        id: p.id,
        name: p.name,
        createdAt: p.createdAt,
        clientId: p.clientId,
        archived: p.archived,
        clientName: p.client?.name ?? '—',
        groupName:  p.group?.name  ?? '—',
        counts,
        opens,
        firstSlot,
        lastSlot,
        inboxCount,
        recipientLists: Array.from(listMap.values()),
      }
    })

    return NextResponse.json(result)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
