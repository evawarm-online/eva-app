import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

// POST /api/recipients/bulk-actions
// body: { action: 'activate' | 'deactivate' | 'unassign' | 'delete', ids: string[] }
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { action, ids } = body as { action: string; ids: string[] }

    if (!action || !Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json({ error: 'action and ids[] are required' }, { status: 400 })
    }

    if (action === 'activate') {
      await prisma.recipient.updateMany({
        where: { id: { in: ids } },
        data: { status: 'active' },
      })
      return NextResponse.json({ ok: true, affected: ids.length })
    }

    if (action === 'deactivate') {
      await prisma.recipient.updateMany({
        where: { id: { in: ids } },
        data: { status: 'inactive' },
      })
      return NextResponse.json({ ok: true, affected: ids.length })
    }

    if (action === 'unassign') {
      // Remove from their recipient list; the recipient records are kept
      const { count } = await prisma.recipient.updateMany({
        where: { id: { in: ids } },
        data: { recipientListId: null },
      })
      return NextResponse.json({ ok: true, affected: count })
    }

    if (action === 'delete') {
      // Delete scheduled emails first to satisfy FK constraints
      await prisma.scheduledEmail.deleteMany({ where: { recipientId: { in: ids } } })
      const { count } = await prisma.recipient.deleteMany({ where: { id: { in: ids } } })
      await prisma.activityLog.create({
        data: { message: `Bulk deleted ${count} recipient(s)`, level: 'info' },
      })
      return NextResponse.json({ ok: true, affected: count })
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
