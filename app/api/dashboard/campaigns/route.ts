import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getPlanStats } from '@/lib/planStats'

// GET /api/dashboard/campaigns
// Returns all SchedulePlans with detailed per-campaign metrics for the dashboard report.
export async function GET() {
  try {
    const plans = await prisma.schedulePlan.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        client: { select: { name: true } },
        group:  { select: { name: true } },
      },
    })

    const [stats, errorGroups] = await Promise.all([
      getPlanStats(prisma, plans.map(p => p.id)),
      prisma.scheduledEmail.groupBy({
        by: ['schedulePlanId', 'errorMessage'],
        where: { status: 'Failed', schedulePlanId: { not: null }, errorMessage: { not: null } },
        _count: { _all: true },
      }),
    ])

    const errorsByPlan = new Map<string, Record<string, number>>()
    for (const g of errorGroups) {
      if (!g.schedulePlanId || !g.errorMessage) continue
      const errors = errorsByPlan.get(g.schedulePlanId) ?? {}
      const key = g.errorMessage.slice(0, 80)
      errors[key] = (errors[key] || 0) + g._count._all
      errorsByPlan.set(g.schedulePlanId, errors)
    }

    const result = plans.map(p => {
      const s = stats.get(p.id)
      const total      = s?.total      ?? 0
      const sent       = s?.Sent       ?? 0
      const failed     = s?.Failed     ?? 0
      const scheduled  = s?.Scheduled  ?? 0
      const processing = s?.Processing ?? 0
      const cancelled  = s?.Cancelled  ?? 0
      const opens      = s?.opens      ?? 0
      const openRate   = sent > 0 ? Math.round((opens / sent) * 100) : 0
      const deliveryRate = total > 0 ? Math.round((sent / total) * 100) : 0

      const firstSlot = s?.firstSlot ?? null
      const lastSlot  = s?.lastSlot  ?? null

      // Top error reasons
      const topErrors = Object.entries(errorsByPlan.get(p.id) ?? {})
        .sort((a, b) => b[1] - a[1])
        .slice(0, 2)
        .map(([reason, count]) => ({ reason, count }))

      // Overall campaign status
      const campaignStatus =
        total === 0              ? 'empty' :
        scheduled + processing > 0 ? 'active' :
        failed > 0 && sent === 0   ? 'failed' :
        failed > 0                 ? 'partial' :
                                    'completed'

      return {
        id: p.id,
        name: p.name,
        archived: p.archived,
        createdAt: p.createdAt.toISOString(),
        clientName: p.client?.name ?? '—',
        groupName:  p.group?.name  ?? '—',
        counts: { total, sent, failed, scheduled, processing, cancelled },
        opens, openRate, deliveryRate,
        firstSlot, lastSlot,
        topErrors,
        campaignStatus,
      }
    })

    return NextResponse.json(result)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

