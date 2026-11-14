import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const body = await req.json()
    const { status, archived, slots } = body

    if (slots !== undefined) {
      // Re-schedule: update slot dates/times
      for (const slot of slots as { id: string; scheduledDate: string; startTime: string; intervalMinutes?: number }[]) {
        await prisma.scheduleSlot.update({
          where: { id: slot.id },
          data: {
            scheduledDate: slot.scheduledDate,
            startTime: slot.startTime,
            ...(slot.intervalMinutes !== undefined ? { intervalMinutes: slot.intervalMinutes } : {}),
          },
        })
      }
      // Also update pending ScheduledEmail times
      const updatedSlots = await prisma.scheduleSlot.findMany({ where: { schedulePlanId: id } })
      for (const slot of updatedSlots) {
        const slotDt = new Date(`${slot.scheduledDate}T${slot.startTime}:00`)
        const emails = await prisma.scheduledEmail.findMany({
          where: { scheduleSlotId: slot.id, status: 'Scheduled' },
          orderBy: { scheduledAt: 'asc' },
        })
        for (let i = 0; i < emails.length; i++) {
          const newTime = new Date(slotDt.getTime() + i * slot.intervalMinutes * 60 * 1000)
          await prisma.scheduledEmail.update({ where: { id: emails[i].id }, data: { scheduledAt: newTime } })
        }
      }
      const plan = await prisma.schedulePlan.findUnique({ where: { id } })
      return NextResponse.json({ ok: true, plan })
    }

    const updateData: Record<string, unknown> = {}
    if (status !== undefined) updateData.status = status
    if (archived !== undefined) updateData.archived = archived

    // If cancelling, also mark all pending emails as Cancelled
    if (status === 'Cancelled') {
      await prisma.scheduledEmail.updateMany({
        where: { schedulePlanId: id, status: 'Scheduled' },
        data: { status: 'Cancelled' },
      })
    }

    const plan = await prisma.schedulePlan.update({ where: { id }, data: updateData })
    await prisma.activityLog.create({
      data: {
        message: `Schedule plan "${plan.name}" ${status ? `status → ${status}` : 'updated'}`,
        level: 'info', category: 'user_action',
      },
    })
    return NextResponse.json(plan)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    // Delete all associated scheduled emails first (cascade not guaranteed on soft relations)
    await prisma.scheduledEmail.deleteMany({ where: { schedulePlanId: id } })
    await prisma.scheduleSlot.deleteMany({ where: { schedulePlanId: id } })
    const plan = await prisma.schedulePlan.delete({ where: { id } })
    await prisma.activityLog.create({
      data: { message: `Schedule plan "${plan.name}" deleted`, level: 'info', category: 'user_action' },
    })
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
