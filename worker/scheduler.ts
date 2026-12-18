import cron from 'node-cron'
import { PrismaClient } from '@prisma/client'
import { runSendQueue } from '../lib/sendQueue'

/**
 * Worker scheduler — runs as a long-lived background process.
 * Uses DIRECT_URL (port 5432) instead of DATABASE_URL (pgBouncer port 6543).
 */
const dbUrl = process.env.DIRECT_URL || process.env.DATABASE_URL
if (!dbUrl) {
  console.error('FATAL: Neither DIRECT_URL nor DATABASE_URL is set')
  process.exit(1)
}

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

// Keep DB connection alive — Supabase free tier auto-suspends after ~5 min inactivity.
setInterval(async () => {
  try {
    await prisma.$queryRaw`SELECT 1`
  } catch {
    // Ignore — the next run will reconnect automatically
  }
}, 4 * 60 * 1000)

log('🚀 Scheduler worker started — polling every 30 seconds')
cron.schedule('*/30 * * * * *', async () => {
  try {
    const result = await runSendQueue(prisma, { updateLastCronAt: false })
    if (result.skipped) {
      log(result.reason || 'Scheduler is paused — skipping run')
    } else if ((result.processed ?? 0) > 0) {
      log(`Processed ${result.processed}: ${result.sent ?? 0} sent, ${result.failed ?? 0} failed`)
    }
  } catch (err) {
    log(`Unhandled error in processQueue: ${err}`)
  }
})
