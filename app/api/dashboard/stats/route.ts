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
          scheduledEmails: {
            select: {
              status: true,
              errorMessage: true,
            },
          },
        },
      }),
      prisma.appSettings.findUnique({ where: { id: 'singleton' }, select: { lastCronAt: true, schedulerActive: true } }),
    ])

    // Build per-client success/fail breakdown
    const clientStats = clients.map(c => {
      const sent = c.scheduledEmails.filter(e => e.status === 'Sent').length
      const failed = c.scheduledEmails.filter(e => e.status === 'Failed').length
      const scheduled = c.scheduledEmails.filter(e => e.status === 'Scheduled').length
      const total = c.scheduledEmails.length
      const successRate = total > 0 ? Math.round((sent / total) * 100) : 0

      // Collect unique error reasons
      const errors: Record<string, number> = {}
      c.scheduledEmails
        .filter(e => e.status === 'Failed' && e.errorMessage)
        .forEach(e => {
          const key = (e.errorMessage || 'Unknown error').slice(0, 80)
          errors[key] = (errors[key] || 0) + 1
        })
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
