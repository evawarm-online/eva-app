import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

/**
 * GET /api/debug/cron-status
 * 
 * Full diagnostic endpoint — checks every layer of the cron pipeline:
 * 1. Scheduler active flag (AppSettings)
 * 2. CRON_SECRET env var
 * 3. DB connection
 * 4. Pending/stuck emails in queue
 * 5. Connected inboxes
 * 6. Recent activity log (last 5 entries)
 * 7. Provider setting
 * 
 * No auth required (internal tool).
 */
export async function GET() {
  const checks: Record<string, unknown> = {}

  // 1. Env vars
  checks.env = {
    CRON_SECRET_SET: !!process.env.CRON_SECRET,
    CRON_SECRET_LENGTH: process.env.CRON_SECRET?.length ?? 0,
    GOOGLE_CLIENT_ID_SET: !!process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET_SET: !!process.env.GOOGLE_CLIENT_SECRET,
    GOOGLE_REDIRECT_URI: process.env.GOOGLE_REDIRECT_URI || '(not set)',
    NEXTAUTH_URL: process.env.NEXTAUTH_URL || '(not set)',
    NODE_ENV: process.env.NODE_ENV,
    DATABASE_URL_SET: !!process.env.DATABASE_URL,
  }

  // 2. DB connection + AppSettings
  try {
    let settings = await prisma.appSettings.findUnique({ where: { id: 'singleton' } })
    if (!settings) {
      settings = await prisma.appSettings.create({
        data: { id: 'singleton', timezone: 'Asia/Kolkata', emailProvider: 'demo', schedulerActive: true },
      })
    }
    checks.appSettings = {
      schedulerActive: settings.schedulerActive,
      emailProvider: settings.emailProvider,
      timezone: settings.timezone,
    }
    checks.db = 'connected'
  } catch (e) {
    checks.db = `ERROR: ${String(e)}`
    checks.appSettings = null
  }

  // 3. Queue status
  try {
    const now = new Date()
    const [scheduledCount, overdueCount, processingCount, failedCount, sentCount] = await Promise.all([
      prisma.scheduledEmail.count({ where: { status: 'Scheduled' } }),
      prisma.scheduledEmail.count({ where: { status: 'Scheduled', scheduledAt: { lte: now } } }),
      prisma.scheduledEmail.count({ where: { status: 'Processing' } }),
      prisma.scheduledEmail.count({ where: { status: 'Failed' } }),
      prisma.scheduledEmail.count({ where: { status: 'Sent' } }),
    ])

    // Check for stuck processing (> 5 min)
    const stuckCutoff = new Date(now.getTime() - 5 * 60 * 1000)
    const stuckCount = await prisma.scheduledEmail.count({
      where: { status: 'Processing', updatedAt: { lte: stuckCutoff } },
    })

    // Get next due email
    const nextDue = await prisma.scheduledEmail.findFirst({
      where: { status: 'Scheduled' },
      orderBy: { scheduledAt: 'asc' },
      select: { id: true, scheduledAt: true, inboxId: true },
    })

    checks.queue = {
      scheduledTotal: scheduledCount,
      overdueNow: overdueCount,
      processing: processingCount,
      stuckProcessing: stuckCount,
      failed: failedCount,
      sent: sentCount,
      nextDue: nextDue
        ? { scheduledAt: nextDue.scheduledAt, isOverdue: nextDue.scheduledAt <= now }
        : null,
    }
  } catch (e) {
    checks.queue = `ERROR: ${String(e)}`
  }

  // 4. Inbox status
  try {
    const inboxes = await prisma.inbox.findMany({
      select: { id: true, email: true, connectionStatus: true, provider: true, isDemo: true,
        oauthTokenJson: true },
    })
    checks.inboxes = inboxes.map(ix => ({
      email: ix.email,
      connectionStatus: ix.connectionStatus,
      provider: ix.provider,
      isDemo: ix.isDemo,
      hasOauthToken: !!ix.oauthTokenJson,
      // Check if token has refresh_token
      hasRefreshToken: ix.oauthTokenJson
        ? !!JSON.parse(ix.oauthTokenJson).refresh_token
        : false,
      tokenExpiryDate: ix.oauthTokenJson
        ? JSON.parse(ix.oauthTokenJson).expiry_date
          ? new Date(JSON.parse(ix.oauthTokenJson).expiry_date).toISOString()
          : 'no expiry'
        : null,
      tokenExpired: ix.oauthTokenJson && JSON.parse(ix.oauthTokenJson).expiry_date
        ? Date.now() > JSON.parse(ix.oauthTokenJson).expiry_date
        : false,
    }))
  } catch (e) {
    checks.inboxes = `ERROR: ${String(e)}`
  }

  // 5. Recent activity log
  try {
    const recentLogs = await prisma.activityLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { message: true, level: true, createdAt: true },
    })
    checks.recentActivity = recentLogs
  } catch (e) {
    checks.recentActivity = `ERROR: ${String(e)}`
  }

  // 6. Server time (important — scheduled times are stored in UTC)
  checks.serverTime = {
    utc: new Date().toISOString(),
    localTimezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  }

  // 7. Summary — what's actually wrong
  const issues: string[] = []

  if (!process.env.CRON_SECRET) {
    issues.push('CRITICAL: CRON_SECRET env var not set — every cron call returns 401, NO emails will ever send')
  }
  if (checks.appSettings && !(checks.appSettings as Record<string, unknown>).schedulerActive) {
    issues.push('Scheduler is PAUSED in Settings — enable it to resume sending')
  }
  if (checks.queue && typeof checks.queue === 'object') {
    const q = checks.queue as Record<string, unknown>
    if ((q.overdueNow as number) > 0 && (q.scheduledTotal as number) > 0) {
      issues.push(`${q.overdueNow} email(s) are OVERDUE and not being processed — cron may not be running`)
    }
    if ((q.stuckProcessing as number) > 0) {
      issues.push(`${q.stuckProcessing} email(s) stuck in Processing > 5 min — server may have crashed mid-send`)
    }
  }
  if (Array.isArray(checks.inboxes)) {
    const noToken = (checks.inboxes as Record<string, unknown>[]).filter(
      ix => ix.connectionStatus === 'connected' && !ix.hasOauthToken
    )
    const noRefresh = (checks.inboxes as Record<string, unknown>[]).filter(
      ix => ix.connectionStatus === 'connected' && ix.hasOauthToken && !ix.hasRefreshToken
    )
    const expired = (checks.inboxes as Record<string, unknown>[]).filter(
      ix => ix.tokenExpired && ix.connectionStatus === 'connected'
    )
    if (noToken.length) issues.push(`${noToken.length} inbox(es) marked connected but have NO OAuth token`)
    if (noRefresh.length) issues.push(`${noRefresh.length} inbox(es) have NO refresh_token — will fail after 1 hour. Reconnect: ${(noRefresh as Record<string, unknown>[]).map(i => i.email).join(', ')}`)
    if (expired.length) issues.push(`${expired.length} inbox(es) have EXPIRED access tokens (will auto-refresh if refresh_token exists)`)
  }

  checks.issues = issues.length === 0 ? ['No issues detected'] : issues
  checks.verdict = issues.length === 0 ? 'ALL_OK' : 'PROBLEMS_FOUND'

  return NextResponse.json(checks, { status: 200 })
}
