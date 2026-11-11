import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

// PATCH /api/schedule-plans/[id]
// Body: { archived: boolean }  — toggles archive state of a SchedulePlan
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const body = await req.json()
    const plan = await prisma.schedulePlan.update({
      where: { id },
      data:  { archived: Boolean(body.archived) },
      select: { id: true, archived: true },
    })
    return NextResponse.json(plan)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

// DELETE /api/schedule-plans/[id]
// Hard-delete a plan and all its emails (cascade)
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    await prisma.schedulePlan.delete({ where: { id } })
    return NextResponse.json({ ok: true })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

