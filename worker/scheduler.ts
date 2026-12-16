import cron from 'node-cron'
import { PrismaClient } from '@prisma/client'
import { DemoEmailProvider } from './providers/DemoEmailProvider'
import { GmailEmailProvider } from './providers/GmailEmailProvider'
import type { EmailProvider } from './providers/EmailProvider'
import { formatUnauthorizedListsError } from '../lib/recipientListAuth'

/**
 * Worker scheduler — runs as a long-lived background process on Render.
 *
 * Uses DIRECT_URL (port 5432) instead of DATABASE_URL (pgBouncer port 6543)
 * because:
 * 1. PgBouncer in transaction mode breaks node-cron's repeated connection pattern
 * 2. Long-lived processes benefit from a persistent direct connection
 * 3. pgBouncer is designed for short-lived serverless functions, not workers
 */
const dbUrl = process.env.DIRECT_URL || process.env.DATABASE_URL
if (!dbUrl) {
  console.error('FATAL: Neither DIRECT_URL nor DATABASE_URL is set')
  process.exit(1)
}

// Add connection timeouts so Supabase cold-start doesn't silently hang
function addWorkerParam(url: string, param: string): string {
  return url.includes(param) ? url : url + (url.includes('?') ? '&' : '?') + param
}
let workerDbUrl = dbUrl
workerDbUrl = addWorkerParam(workerDbUrl, 'connection_timeout=30')
workerDbUrl = addWorkerParam(workerDbUrl, 'pool_timeout=30')

const prisma = new PrismaClient({
  datasources: { db: { url: workerDbUrl } },
  log: ['error', 'warn'],
})

function log(message: string) {
  const ts = new Date().toISOString()
  console.log(`[${ts}] WORKER: ${message}`)
}

async function getProvider(): Promise<EmailProvider> {
  const settings = await prisma.appSettings.findUnique({ where: { id: 'singleton' } })
  if (settings?.emailProvider === 'gmail') {
    return new GmailEmailProvider()
  }
  return new DemoEmailProvider()
}

async function processQueue() {
  const settings = await prisma.appSettings.findUnique({ where: { id: 'singleton' } })
  if (!settings?.schedulerActive) {
    log('Scheduler is paused — skipping run')
    return
  }

  const now = new Date()

  // ── CRASH RECOVERY ────────────────────────────────────────────────────────
  // Reset emails stuck in 'Processing' for more than 5 minutes.
  // Handles crashes mid-send so emails never get stuck permanently.
  const stuckCutoff = new Date(now.getTime() - 5 * 60 * 1000)
  const stuckReset = await prisma.scheduledEmail.updateMany({
    where: {
      status: 'Processing',
      updatedAt: { lte: stuckCutoff },
    },
    data: { status: 'Scheduled' },
  })
  if (stuckReset.count > 0) {
    log(`Recovered ${stuckReset.count} stuck Processing email(s) → Scheduled`)
    await prisma.activityLog.create({
      data: { message: `Recovered ${stuckReset.count} stuck Processing email(s)`, level: 'warn' },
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
    take: 50, // process max 50 per cycle
  })

  if (due.length === 0) {
    log('No emails due for sending')
    return
  }

  log(`Found ${due.length} email(s) to process`)
  const provider = await getProvider()

  for (const email of due) {
    // Idempotency: atomically mark as Processing — only proceed if update succeeded
    const updated = await prisma.scheduledEmail.updateMany({
      where: { id: email.id, status: 'Scheduled' },
      data: { status: 'Processing', attempts: { increment: 1 } },
    })

    if (updated.count === 0) {
      log(`Skipping ${email.id} — already being processed`)
      continue
    }

    log(`Processing: ${email.inbox.email} → ${email.recipient.email} (${email.messageSet.subject})`)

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
          },
        })
        log(`⛔ ${blockMsg}`)
        continue
      }

      const result = await provider.send({
        from: email.inbox.email,
        to: email.recipient.email,
        replyTo: email.messageSet.replyTo ?? undefined,
        subject: email.messageSet.subject,
        body: email.messageSet.message,
        scheduledEmailId: email.id,
      })

      if (result.success) {
        await prisma.scheduledEmail.update({
          where: { id: email.id },
          data: {
            status: 'Sent',
            sentAt: new Date(),
            generatedBody: result.generatedBody ?? null,
            errorMessage: null,
          },
        })

        // Update recipient lastReceived
        await prisma.recipient.update({
          where: { id: email.recipientId },
          data: { lastReceived: new Date() },
        })

        await prisma.activityLog.create({
          data: {
            message: `Sent: ${email.inbox.email} → ${email.recipient.email} | "${email.messageSet.subject}"`,
            level: 'info',
          },
        })

        log(`✅ Sent: ${email.inbox.email} → ${email.recipient.email}`)
      } else {
        await prisma.scheduledEmail.update({
          where: { id: email.id },
          data: {
            status: 'Failed',
            errorMessage: result.errorMessage ?? 'Unknown error',
          },
        })

        await prisma.activityLog.create({
          data: {
            message: `Failed: ${email.inbox.email} → ${email.recipient.email} | ${result.errorMessage}`,
            level: 'error',
          },
        })

        log(`❌ Failed: ${email.inbox.email} → ${email.recipient.email}: ${result.errorMessage}`)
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
        },
      })
      log(`💥 Error processing ${email.id}: ${message}`)
    }
  }
}

// Keep DB connection alive — Supabase free tier auto-suspends after ~5 min inactivity.
// Ping every 4 minutes to prevent connection drops between cron runs.
setInterval(async () => {
  try {
    await prisma.$queryRaw`SELECT 1`
  } catch {
    // Ignore — the next cron run will reconnect automatically
  }
}, 4 * 60 * 1000)

// Run every 30 seconds
log('🚀 Scheduler worker started — polling every 30 seconds')
cron.schedule('*/30 * * * * *', async () => {
  try {
    await processQueue()
  } catch (err) {
    log(`Unhandled error in processQueue: ${err}`)
  }
})

// Also run immediately on startup
processQueue().catch((err) => log(`Startup run error: ${err}`))

// Graceful shutdown
process.on('SIGINT', async () => {
  log('Worker shutting down...')
  await prisma.$disconnect()
  process.exit(0)
})
process.on('SIGTERM', async () => {
  log('Worker shutting down...')
  await prisma.$disconnect()
  process.exit(0)
})
