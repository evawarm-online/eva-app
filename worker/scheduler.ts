import cron from 'node-cron'
import { PrismaClient } from '@prisma/client'
import { DemoEmailProvider } from './providers/DemoEmailProvider'
import { GmailEmailProvider } from './providers/GmailEmailProvider'
import type { EmailProvider } from './providers/EmailProvider'

const prisma = new PrismaClient()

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

  // Find all emails that are due and still in "Scheduled" status
  const due = await prisma.scheduledEmail.findMany({
    where: {
      status: 'Scheduled',
      scheduledAt: { lte: now },
    },
    include: {
      inbox: true,
      recipient: true,
      messageSet: true,
    },
    take: 20, // process max 20 per cycle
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
