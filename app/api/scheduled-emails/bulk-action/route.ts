import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

/**
 * POST /api/scheduled-emails/bulk-action
 * Body: { action: 'retry' | 'cancel' | 'delete', ids?: string[], all?: boolean, allFilter?: object }
 *
 * - ids: array of specific email IDs
 * - action='retry-all-failed': resets ALL Failed emails with < 3 attempts (no ids needed)
 */
export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { action, ids } = body as { action: string; ids?: string[] }

    if (!action) return NextResponse.json({ error: 'action is required' }, { status: 400 })

    // ── RETRY ALL FAILED (global, no ids needed) ────────────────────────────
    if (action === 'retry-all-failed') {
      const result = await prisma.scheduledEmail.updateMany({
        where: { status: 'Failed', attempts: { lt: 3 } },
        data: { status: 'Scheduled', errorMessage: null, scheduledAt: new Date() },
      })
      await prisma.activityLog.create({
        data: {
          message: `Bulk retry-all: reset ${result.count} Failed email(s) to Scheduled`,
          level: 'info', category: 'user_action',
        },
      })
      return NextResponse.json({ affected: result.count })
    }

    // ── ALL OTHER BULK ACTIONS require ids ──────────────────────────────────
    if (!ids?.length) return NextResponse.json({ error: 'ids array is required' }, { status: 400 })

    let affected = 0

    if (action === 'retry') {
      const result = await prisma.scheduledEmail.updateMany({
        where: { id: { in: ids }, status: 'Failed' },
        data: { status: 'Scheduled', errorMessage: null, scheduledAt: new Date() },
      })
      affected = result.count
      await prisma.activityLog.create({
        data: {
          message: `Bulk retry: reset ${affected} email(s) to Scheduled`,
          level: 'info', category: 'user_action',
        },
      })
    } else if (action === 'cancel') {
      const result = await prisma.scheduledEmail.updateMany({
        where: { id: { in: ids }, status: { in: ['Scheduled', 'Failed'] } },
        data: { status: 'Cancelled' },
      })
      affected = result.count
      await prisma.activityLog.create({
        data: {
          message: `Bulk cancel: cancelled ${affected} email(s)`,
          level: 'info', category: 'user_action',
        },
      })
    } else if (action === 'delete') {
      // Only allow deleting Sent/Cancelled/Failed — never Scheduled/Processing
      const result = await prisma.scheduledEmail.deleteMany({
        where: { id: { in: ids }, status: { in: ['Sent', 'Cancelled', 'Failed'] } },
      })
      affected = result.count
      await prisma.activityLog.create({
        data: {
          message: `Bulk delete: permanently deleted ${affected} email record(s)`,
          level: 'warning', category: 'user_action',
        },
      })
    } else {
      return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 })
    }

    return NextResponse.json({ affected })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

