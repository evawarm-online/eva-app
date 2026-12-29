import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET() {
  try {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const tomorrow = new Date(today)
    tomorrow.setDate(tomorrow.getDate() + 1)

    const [
      totalClients,
      connectedInboxes,
      activeRecipients,
      scheduled,
      sentToday,
      failed,
      clients,
      statusGroups,
      errorGroups,
      appSettings,
    ] = await Promise.all([
      prisma.client.count({ where: { status: 'active' } }),
      prisma.inbox.count({ where: { connectionStatus: { in: ['connected', 'demo_connected'] }, status: 'active' } }),
      prisma.recipient.count({ where: { status: 'active' } }),
      prisma.scheduledEmail.count({ where: { status: 'Scheduled' } }),
      prisma.scheduledEmail.count({
        where: { status: 'Sent', sentAt: { gte: today, lt: tomorrow } },
      }),
      prisma.scheduledEmail.count({ where: { status: 'Failed' } }),
      prisma.client.findMany({
        where: { status: 'active' },
        select: {
          id: true,
          name: true,
        },
      }),
      prisma.scheduledEmail.groupBy({ by: ['clientId', 'status'], _count: { _all: true } }),
      prisma.scheduledEmail.groupBy({
        by: ['clientId', 'errorMessage'],
        where: { status: 'Failed', errorMessage: { not: null } },
        _count: { _all: true },
      }),
      prisma.appSettings.findUnique({ where: { id: 'singleton' }, select: { lastCronAt: true, schedulerActive: true } }),
    ])

    // Build per-client success/fail breakdown
    const clientStats = clients.map(c => {
      const byStatus = statusGroups.filter(g => g.clientId === c.id)
      const countOf = (status: string) => byStatus.find(g => g.status === status)?._count._all ?? 0
      const sent = countOf('Sent')
      const failed = countOf('Failed')
      const scheduled = countOf('Scheduled')
      const total = byStatus.reduce((sum, g) => sum + g._count._all, 0)
      const successRate = total > 0 ? Math.round((sent / total) * 100) : 0

      // Collect unique error reasons
      const errors: Record<string, number> = {}
      for (const g of errorGroups) {
        if (g.clientId !== c.id || !g.errorMessage) continue
        const key = g.errorMessage.slice(0, 80)
        errors[key] = (errors[key] || 0) + g._count._all
      }
      const topErrors = Object.entries(errors)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([reason, count]) => ({ reason, count }))

      return {
        id: c.id,
        name: c.name,
        sent,
        failed,
        scheduled,
        total,
        successRate,
        topErrors,
      }
    })

    return NextResponse.json({
      totalClients,
      connectedInboxes,
      activeRecipients,
      scheduled,
      sentToday,
      failed,
      clientStats,
      lastCronAt: appSettings?.lastCronAt ?? null,
      schedulerActive: appSettings?.schedulerActive ?? true,
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
