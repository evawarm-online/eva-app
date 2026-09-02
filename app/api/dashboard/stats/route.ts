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
    ] = await Promise.all([
      prisma.client.count({ where: { status: 'active' } }),
      prisma.inbox.count({ where: { connectionStatus: { in: ['connected', 'demo_connected'] }, status: 'active' } }),
      prisma.recipient.count({ where: { status: 'active' } }),
      prisma.scheduledEmail.count({ where: { status: 'Scheduled' } }),
      prisma.scheduledEmail.count({
        where: { status: 'Sent', sentAt: { gte: today, lt: tomorrow } },
      }),
      prisma.scheduledEmail.count({ where: { status: 'Failed' } }),
    ])

    return NextResponse.json({
      totalClients,
      connectedInboxes,
      activeRecipients,
      scheduled,
      sentToday,
      failed,
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
