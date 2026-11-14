import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const set = await prisma.messageSet.findUnique({ where: { id } })
    if (!set) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json(set)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const body = await req.json()
    const set = await prisma.messageSet.update({ where: { id }, data: body })
    return NextResponse.json(set)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    // Block delete if there are still pending/scheduled emails referencing this set
    const pendingCount = await prisma.scheduledEmail.count({
      where: { messageSetId: id, status: { in: ['Scheduled', 'Pending'] } },
    })
    if (pendingCount > 0) {
      return NextResponse.json(
        { error: `Cannot delete — ${pendingCount} pending/scheduled email${pendingCount !== 1 ? 's' : ''} still reference this message set. Cancel those campaigns first.` },
        { status: 409 }
      )
    }

    // Run everything in a transaction:
    // 1. Remove FK from ScheduleSlot (nullable — set to null)
    // 2. Remove FK from ScheduledEmail via raw SQL (non-nullable in Prisma schema but
    //    the DB column may allow it; we use a placeholder messageSetId that points nowhere,
    //    OR we just delete historical sent/failed emails referencing this set)
    // Safe choice: delete only Sent/Failed/Cancelled scheduled emails for this set,
    // then null-out slots, then delete the message set.
    await prisma.$transaction([
      // Delete historical (non-pending) scheduled emails referencing this set
      prisma.scheduledEmail.deleteMany({
        where: { messageSetId: id },
      }),
      // Null out ScheduleSlot optional references
      prisma.scheduleSlot.updateMany({
        where: { messageSetId: id },
        data: { messageSetId: null },
      }),
    ])

    // 3. Now delete the message set itself
    await prisma.messageSet.delete({ where: { id } })
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
