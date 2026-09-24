import { NextResponse } from 'next/server'

/**
 * GET /api/ping
 *
 * Ultra-lightweight health check endpoint.
 * Used by cron-job.org as a keep-alive ping to prevent Render free tier
 * from spinning down the instance (Render spins down after 15 min of inactivity).
 *
 * Setup: Create a SECOND cron-job.org job that pings this URL every 10 minutes.
 * No auth required — it returns a plain 200 with minimal JSON.
 */
export async function GET() {
  return NextResponse.json(
    { ok: true, ts: new Date().toISOString() },
    {
      status: 200,
      headers: {
        // No caching — always a fresh response
        'Cache-Control': 'no-store',
      },
    }
  )
}
