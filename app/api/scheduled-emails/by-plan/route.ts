import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getPlanRecipientLists, getPlanStats } from '@/lib/planStats'
import { syncCompletedSchedulePlans } from '@/lib/schedulePlanSync'

// GET /api/scheduled-emails/by-plan
// Returns all SchedulePlans with per-status email counts, inboxCount, and recipientLists.
// ?idsOnly=true returns just [{ id }].
export async function GET(req: Request) {
  try {
    await syncCompletedSchedulePlans(prisma)

    const { searchParams } = new URL(req.url)
    const clientId = searchParams.get('clientId') || undefined

    const archivedParam = searchParams.get('archived')
    const archivedFilter = archivedParam === 'true' ? true : archivedParam === 'false' ? false : undefined

    const where = {
      ...(clientId ? { clientId } : {}),
      ...(archivedFilter !== undefined ? { archived: archivedFilter } : {}),
    }

    if (searchParams.get('idsOnly') === 'true') {
      return NextResponse.json(await prisma.schedulePlan.findMany({ where, select: { id: true } }))
    }

    const plans = await prisma.schedulePlan.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        client: { select: { name: true } },
        group:  { select: { name: true } },
      },
    })

    const planIds = plans.map(p => p.id)
    const [stats, lists] = await Promise.all([
      getPlanStats(prisma, planIds),
      getPlanRecipientLists(prisma, planIds),
    ])

    const listsByPlan = new Map<string, { id: string; name: string; description: string | null }[]>()
    for (const { planId, ...list } of lists) {
      const existing = listsByPlan.get(planId)
      if (existing) existing.push(list)
      else listsByPlan.set(planId, [list])
    }

    const result = plans.map(p => {
      const s = stats.get(p.id)
      return {
        id: p.id,
        name: p.name,
        createdAt: p.createdAt,
        clientId: p.clientId,
        archived: p.archived,
        clientName: p.client?.name ?? '—',
        groupName:  p.group?.name  ?? '—',
        counts: {
          Scheduled:  s?.Scheduled  ?? 0,
          Processing: s?.Processing ?? 0,
          Sent:       s?.Sent       ?? 0,
          Failed:     s?.Failed     ?? 0,
          Cancelled:  s?.Cancelled  ?? 0,
          total:      s?.total      ?? 0,
        },
        opens: s?.opens ?? 0,
        firstSlot: s?.firstSlot ?? null,
        lastSlot:  s?.lastSlot  ?? null,
        lastUpdated: s?.lastUpdated ?? null,
        inboxCount: s?.inboxCount ?? 0,
        recipientLists: listsByPlan.get(p.id) ?? [],
      }
    })

    return NextResponse.json(result)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
