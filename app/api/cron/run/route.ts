import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { buildHtmlBody, buildRawGmailMessage } from '@/worker/providers/emailBuilder'
import { formatUnauthorizedListsError } from '@/lib/recipientListAuth'

/**
 * Replace {{name}} and {{email}} template variables with recipient values.
 * Works in both subject lines and message bodies.
 */
function substituteVariables(template: string, recipient: { name?: string | null; email: string }): string {
  return template
    .replace(/\{\{\s*name\s*\}\}/gi, recipient.name || '')
    .replace(/\{\{\s*email\s*\}\}/gi, recipient.email)
}

/**
 * GET  /api/cron/run  — called by cron-job.org (GET request, every 1 minute)
 * POST /api/cron/run  — also accepted (both methods work)
 *
 * Security: Caller must pass `Authorization: Bearer <CRON_SECRET>` header.
 *
 * cron-job.org setup:
 *   URL:     https://<your-render-app>.onrender.com/api/cron/run
 *   Method:  GET
 *   Headers: Authorization = Bearer <CRON_SECRET>    ← REQUIRED
 *   Schedule: every 1 minute (* * * * *)
 *
 * CRON_SECRET must also be set as an environment variable in Render dashboard.
 * Without it, every call returns 401 and NO emails will ever be sent.
 */

function isAuthorized(req: Request): boolean {
  const authHeader = req.headers.get('authorization')
  // In development: allow all calls (no secret needed)
  if (process.env.NODE_ENV !== 'production') return true
  // In production: require correct Bearer token
  const secret = process.env.CRON_SECRET
  if (!secret) {
    console.error('[CRON] CRON_SECRET environment variable is not set!')
    return false
  }
  return authHeader === `Bearer ${secret}`
}

async function runCron() {
  let settings = await prisma.appSettings.findUnique({ where: { id: 'singleton' } })
  if (!settings) {
    settings = await prisma.appSettings.create({
      data: { id: 'singleton', timezone: 'Asia/Kolkata', emailProvider: 'demo', schedulerActive: true },
    })
  }
  if (!settings.schedulerActive) {
    return { skipped: true, reason: 'Scheduler is paused' }
  }

  const now = new Date()

  // ── STAMP lastCronAt so dashboard can detect cron silence ─────────────────
  await prisma.appSettings.update({
    where: { id: 'singleton' },
    data: { lastCronAt: now },
  }).catch(() => {}) // non-fatal

  // ── AUTO-RETRY: reset Failed emails with < 3 attempts back to Scheduled ───
  // This means transient errors (network blip, Gmail rate limit) self-heal
  // without any manual intervention.
  const autoRetried = await prisma.scheduledEmail.updateMany({
    where: {
      status: 'Failed',
      attempts: { lt: 3 },
      // Only retry emails scheduled within the last 48 hours
      scheduledAt: { gte: new Date(now.getTime() - 48 * 60 * 60 * 1000) },
    },
    data: { status: 'Scheduled', errorMessage: null },
  })
  if (autoRetried.count > 0) {
    console.log(`[CRON] Auto-retried ${autoRetried.count} failed email(s)`)
    await prisma.activityLog.create({
      data: {
        message: `Auto-retried ${autoRetried.count} failed email(s) (attempts < 3)`,
        level: 'info',
        category: 'system',
      },
    }).catch(() => {})
  }

  // ── CRASH RECOVERY ────────────────────────────────────────────────────────
  // Reset emails stuck in 'Processing' for more than 5 minutes back to
  // 'Scheduled' so they get retried on the next cron tick.
  // This handles server crashes mid-send so emails never get stuck forever.
  const stuckCutoff = new Date(now.getTime() - 5 * 60 * 1000)
  const stuckReset = await prisma.scheduledEmail.updateMany({
    where: {
      status: 'Processing',
      updatedAt: { lte: stuckCutoff },
    },
    data: { status: 'Scheduled' },
  })
  if (stuckReset.count > 0) {
    console.log(`[CRON] Recovered ${stuckReset.count} stuck Processing email(s)`)
    await prisma.activityLog.create({
      data: { message: `Recovered ${stuckReset.count} stuck Processing email(s) back to Scheduled`, level: 'warning', category: 'system_error' },
    })
  }

  // Find all emails that are due and still in "Scheduled" status
  const due = await prisma.scheduledEmail.findMany({
    where: {
      status: 'Scheduled',
      scheduledAt: { lte: now },
    },
    include: {
      inbox: true,
      recipient: { include: { recipientList: true } },
      messageSet: true,
    },
    orderBy: { scheduledAt: 'asc' },
    take: 50, // process max 50 per cron cycle (was 20 — increased to handle bursts)
  })

  if (due.length === 0) {
    return { processed: 0, message: 'No emails due', recovered: stuckReset.count }
  }

  let sent = 0
  let failed = 0

  for (const email of due) {
    // Idempotency: atomically claim this email — prevents double-send if two cron
    // instances fire simultaneously (e.g., Render + Vercel both active)
    const updated = await prisma.scheduledEmail.updateMany({
      where: { id: email.id, status: 'Scheduled' },
      data: { status: 'Processing', attempts: { increment: 1 } },
    })
    if (updated.count === 0) continue // already claimed by another runner

    try {
      const list = email.recipient.recipientList
      if (list && !list.authorizationConfirmed) {
        const blockMsg = formatUnauthorizedListsError([list.name], 'send')
        await prisma.scheduledEmail.update({
          where: { id: email.id },
          data: { status: 'Failed', errorMessage: blockMsg },
        })
        await prisma.activityLog.create({
          data: {
            message: `Blocked: ${email.inbox.email} → ${email.recipient.email} | ${blockMsg}`,
            level: 'error',
            category: 'system_error',
          },
        })
        failed++
        continue
      }

      if (email.inbox.isDemo || email.inbox.provider === 'demo') {
        // ── DEMO MODE ──────────────────────────────────────────────────────
        const resolvedBody = substituteVariables(email.messageSet.message, email.recipient)
        const generatedBody = `[DEMO SENT at ${now.toISOString()}]\n\n${resolvedBody}`
        await prisma.scheduledEmail.update({
          where: { id: email.id },
          data: { status: 'Sent', sentAt: now, generatedBody, errorMessage: null },
        })
        await prisma.recipient.update({
          where: { id: email.recipientId },
          data: { lastReceived: now },
        })
        await prisma.activityLog.create({
          data: {
            message: `Sent (demo): ${email.inbox.email} → ${email.recipient.email} | "${email.messageSet.subject}"`,
            level: 'info',
            category: 'system',
          },
        })
        sent++
      } else if (email.inbox.provider === 'gmail' && email.inbox.oauthTokenJson) {
        // ── GMAIL OAUTH SEND ───────────────────────────────────────────────
        const { google } = await import('googleapis')
        const tokenData = JSON.parse(email.inbox.oauthTokenJson)
        const oauth2Client = new google.auth.OAuth2(
          process.env.GOOGLE_CLIENT_ID,
          process.env.GOOGLE_CLIENT_SECRET,
          process.env.GOOGLE_REDIRECT_URI
        )
        oauth2Client.setCredentials(tokenData)

        // Proactively refresh if token is within 60 seconds of expiry
        if (tokenData.expiry_date && Date.now() > tokenData.expiry_date - 60_000) {
          try {
            const { credentials } = await oauth2Client.refreshAccessToken()
            oauth2Client.setCredentials(credentials)
            await prisma.inbox.update({
              where: { id: email.inboxId },
              data: {
                oauthTokenJson: JSON.stringify(credentials),
                connectionStatus: 'connected',
                lastChecked: new Date(),
              },
            })
          } catch (refreshErr: unknown) {
            const refreshMsg = refreshErr instanceof Error ? refreshErr.message : String(refreshErr)
            // Mark inbox as disconnected so UI shows Reconnect Gmail
            await prisma.inbox.update({
              where: { id: email.inboxId },
              data: { connectionStatus: 'disconnected', lastChecked: new Date() },
            }).catch(() => {})
            await prisma.activityLog.create({
              data: {
                message: `Inbox auto-disconnected (token expired/revoked): ${email.inbox.email} — Go to Inboxes to reconnect.`,
                level: 'error',
                category: 'system_error',
              },
            }).catch(() => {})
            throw new Error(
              refreshMsg.includes('invalid_grant')
                ? `Gmail authorization revoked for ${email.inbox.email}. Reconnect via Inboxes.`
                : `Token refresh failed: ${refreshMsg}`
            )
          }
        }

        const gmail = google.gmail({ version: 'v1', auth: oauth2Client })
        const resolvedMessage = substituteVariables(email.messageSet.message, email.recipient)
        const resolvedSubject = substituteVariables(email.messageSet.subject, email.recipient)
        const htmlBody = buildHtmlBody(resolvedMessage, email.id)
        const encoded = buildRawGmailMessage({
          from: email.inbox.email,
          to: email.recipient.email,
          replyTo: email.messageSet.replyTo ?? email.inbox.email,
          subject: resolvedSubject,
          htmlBody,
        })
        await gmail.users.messages.send({ userId: 'me', requestBody: { raw: encoded } })

        await prisma.scheduledEmail.update({
          where: { id: email.id },
          data: { status: 'Sent', sentAt: now, generatedBody: htmlBody, errorMessage: null },
        })
        await prisma.recipient.update({
          where: { id: email.recipientId },
          data: { lastReceived: now },
        })
        await prisma.activityLog.create({
          data: {
            message: `Sent (gmail): ${email.inbox.email} → ${email.recipient.email} | "${email.messageSet.subject}"`,
            level: 'info',
            category: 'system',
          },
        })
        sent++
      } else {
        // ── NO PROVIDER ────────────────────────────────────────────────────
        await prisma.scheduledEmail.update({
          where: { id: email.id },
          data: { status: 'Failed', errorMessage: 'No valid email provider or missing OAuth token' },
        })
        await prisma.activityLog.create({
          data: {
            message: `Failed: ${email.inbox.email} → ${email.recipient.email} | No valid email provider or missing OAuth token`,
            level: 'error',
            category: 'system_error',
          },
        })
        failed++
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unexpected error'
      await prisma.scheduledEmail.update({
        where: { id: email.id },
        data: { status: 'Failed', errorMessage: message },
      })
      await prisma.activityLog.create({
        data: {
          message: `Error: ${email.inbox.email} → ${email.recipient.email} | ${message}`,
          level: 'error',
          category: 'system_error',
        },
      })
      failed++
    }
  }

  return { processed: due.length, sent, failed, recovered: stuckReset.count }
}

export async function GET(req: Request) {
  const now = new Date()
  console.log(`[CRON GET] Triggered at ${now.toISOString()} (UTC)`)
  if (!isAuthorized(req)) {
    console.error('[CRON GET] Unauthorized — check CRON_SECRET env var and Authorization header')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const result = await runCron()
    console.log('[CRON GET]', JSON.stringify(result))
    return NextResponse.json({ ...result, serverTime: now.toISOString() })
  } catch (e) {
    console.error('[CRON] Unhandled error:', e)
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

// POST support — Render Cron Jobs send POST requests by default
export async function POST(req: Request) {
  const now = new Date()
  console.log(`[CRON POST] Triggered at ${now.toISOString()} (UTC)`)
  if (!isAuthorized(req)) {
    console.error('[CRON POST] Unauthorized — check CRON_SECRET env var and Authorization header')
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  try {
    const result = await runCron()
    console.log('[CRON POST]', JSON.stringify(result))
    return NextResponse.json({ ...result, serverTime: now.toISOString() })
  } catch (e) {
    console.error('[CRON] Unhandled error:', e)
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
