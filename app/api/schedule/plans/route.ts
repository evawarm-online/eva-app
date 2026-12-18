import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { syncCompletedSchedulePlans } from '@/lib/schedulePlanSync'

export async function GET() {
  try {
    await syncCompletedSchedulePlans(prisma)
    const plans = await prisma.schedulePlan.findMany({
      where: { archived: false },
      orderBy: { createdAt: 'desc' },
      include: {
        client: { select: { id: true, name: true } },
        group: { select: { id: true, name: true } },
        slots: {
          orderBy: { slotNumber: 'asc' },
          select: {
            id: true, slotNumber: true, scheduledDate: true, startTime: true,
            emailCount: true, intervalMinutes: true, status: true,
          },
        },
        _count: { select: { scheduledEmails: true } },
      },
    })

    // For each plan, get sent/failed counts
    const planIds = plans.map(p => p.id)
    const emailCounts = await prisma.scheduledEmail.groupBy({
      by: ['schedulePlanId', 'status'],
      where: { schedulePlanId: { in: planIds } },
      _count: { id: true },
    })

    const countMap: Record<string, { total: number; sent: number; failed: number; pending: number }> = {}
    for (const ec of emailCounts) {
      const pid = ec.schedulePlanId!
      if (!countMap[pid]) countMap[pid] = { total: 0, sent: 0, failed: 0, pending: 0 }
      countMap[pid].total += ec._count.id
      if (ec.status === 'Sent') countMap[pid].sent += ec._count.id
      else if (ec.status === 'Failed') countMap[pid].failed += ec._count.id
      else countMap[pid].pending += ec._count.id
    }

    const result = plans.map(p => ({
      ...p,
      emailStats: countMap[p.id] || { total: 0, sent: 0, failed: 0, pending: 0 },
    }))

    return NextResponse.json(result)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
