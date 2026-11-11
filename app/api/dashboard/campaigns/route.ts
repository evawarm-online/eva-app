import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

// GET /api/dashboard/campaigns
// Returns all SchedulePlans with detailed per-campaign metrics for the dashboard report.
export async function GET() {
  try {
    const plans = await prisma.schedulePlan.findMany({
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
            errorMessage: true,
          },
        },
      },
    })

    const result = plans.map(p => {
      const em = p.scheduledEmails
      const total      = em.length
      const sent       = em.filter(e => e.status === 'Sent').length
      const failed     = em.filter(e => e.status === 'Failed').length
      const scheduled  = em.filter(e => e.status === 'Scheduled').length
      const processing = em.filter(e => e.status === 'Processing').length
      const cancelled  = em.filter(e => e.status === 'Cancelled').length
      const opens      = em.filter(e => e.openCount > 0).length
      const openRate   = sent > 0 ? Math.round((opens / sent) * 100) : 0
      const deliveryRate = total > 0 ? Math.round((sent / total) * 100) : 0

      const dates    = em.map(e => e.scheduledAt).sort((a, b) => a.getTime() - b.getTime())
      const firstSlot = dates[0]?.toISOString() ?? null
      const lastSlot  = dates[dates.length - 1]?.toISOString() ?? null

      // Top error reasons
      const errorMap: Record<string, number> = {}
      em.filter(e => e.status === 'Failed' && e.errorMessage).forEach(e => {
        const key = (e.errorMessage ?? 'Unknown').slice(0, 80)
        errorMap[key] = (errorMap[key] || 0) + 1
      })
      const topErrors = Object.entries(errorMap)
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

