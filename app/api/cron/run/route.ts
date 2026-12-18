import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { runSendQueue } from '@/lib/sendQueue'

function isAuthorized(req: Request): boolean {
  const authHeader = req.headers.get('authorization')
  if (process.env.NODE_ENV !== 'production') return true
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('[CRON] CRON_SECRET environment variable is not set!')
    return false
  }
  return authHeader === `Bearer ${secret}`
}

async function handleCron(req: Request, method: 'GET' | 'POST') {
  const now = new Date()
  console.log(`[CRON ${method}] Triggered at ${now.toISOString()} (UTC)`)
  if (!isAuthorized(req)) {
    console.error(`[CRON ${method}] Unauthorized — check CRON_SECRET env var and Authorization header`)
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const result = await runSendQueue(prisma, { updateLastCronAt: true })
    console.log(`[CRON ${method}]`, JSON.stringify(result))
    return NextResponse.json({ ...result, serverTime: now.toISOString() })
  } catch (e) {
    console.error('[CRON] Unhandled error:', e)
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function GET(req: Request) {
  return handleCron(req, 'GET')
}

// POST support — Render Cron Jobs send POST requests by default
export async function POST(req: Request) {
  return handleCron(req, 'POST')
}
