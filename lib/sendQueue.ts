import type { PrismaClient } from '@prisma/client'
import { DemoEmailProvider } from '../worker/providers/DemoEmailProvider'
import { GmailEmailProvider } from '../worker/providers/GmailEmailProvider'
import { formatUnauthorizedListsError } from './recipientListAuth'
import { syncCompletedSchedulePlans } from './schedulePlanSync'

/**
 * Replace {{name}} and {{email}} template variables with recipient values.
 */
export function substituteVariables(
  template: string,
  recipient: { name?: string | null; email: string }
): string {
  return template
    .replace(/\{\{\s*name\s*\}\}/gi, recipient.name || '')
    .replace(/\{\{\s*email\s*\}\}/gi, recipient.email)
}

export interface SendQueueResult {
  skipped?: boolean
  reason?: string
  processed?: number
  sent?: number
  failed?: number
  recovered?: number
  archivedPlans?: number
  message?: string
}

/**
 * Processes up to 50 due scheduled emails using either DemoEmailProvider or GmailEmailProvider,
 * applies {{name}}/{{email}} variable substitution (including inbox signatures),
 * enforces recipient-list authorization attestation, and auto-archives completed SchedulePlans.
 */
export async function runSendQueue(
  prisma: PrismaClient,
  options: { updateLastCronAt?: boolean } = {}
): Promise<SendQueueResult> {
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

  if (options.updateLastCronAt) {
    await prisma.appSettings.update({
      where: { id: 'singleton' },
      data: { lastCronAt: now },
    }).catch(() => {})
  }

  // Auto-retry failed emails with < 3 attempts within last 48h
  const autoRetried = await prisma.scheduledEmail.updateMany({
    where: {
      status: 'Failed',
      attempts: { lt: 3 },
      scheduledAt: { gte: new Date(now.getTime() - 48 * 60 * 60 * 1000) },
    },
    data: { status: 'Scheduled', errorMessage: null },
  })
  if (autoRetried.count > 0) {
    await prisma.activityLog.create({
      data: {
        message: `Auto-retried ${autoRetried.count} failed email(s) (attempts < 3)`,
        level: 'info',
        category: 'system',
      },
    }).catch(() => {})
  }

  // Crash recovery: reset emails stuck in Processing > 5 min
  const stuckCutoff = new Date(now.getTime() - 5 * 60 * 1000)
  const stuckReset = await prisma.scheduledEmail.updateMany({
    where: {
      status: 'Processing',
      updatedAt: { lte: stuckCutoff },
    },
    data: { status: 'Scheduled' },
  })
  if (stuckReset.count > 0) {
    await prisma.activityLog.create({
      data: {
        message: `Recovered ${stuckReset.count} stuck Processing email(s) back to Scheduled`,
        level: 'warning',
        category: 'system_error',
      },
    }).catch(() => {})
  }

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
    take: 50,
  })

  if (due.length === 0) {
    const archivedPlans = await syncCompletedSchedulePlans(prisma).catch(() => 0)
    return { processed: 0, message: 'No emails due', recovered: stuckReset.count, archivedPlans }
  }

  const demoProvider = new DemoEmailProvider()
  const gmailProvider = new GmailEmailProvider(prisma)

  let sent = 0
  let failed = 0

  for (const email of due) {
    const updated = await prisma.scheduledEmail.updateMany({
      where: { id: email.id, status: 'Scheduled' },
      data: { status: 'Processing', attempts: { increment: 1 } },
    })
    if (updated.count === 0) continue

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

      const resolvedSubject = substituteVariables(email.messageSet.subject, email.recipient)
      const resolvedBody = substituteVariables(email.messageSet.message, email.recipient)
      const resolvedSignature = email.inbox.signature
        ? substituteVariables(email.inbox.signature, email.recipient)
        : undefined

      const isDemo = email.inbox.isDemo || email.inbox.provider === 'demo'
      const isGmail = !isDemo && email.inbox.provider === 'gmail'

      if (!isDemo && !isGmail) {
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
        continue
      }

      const provider = isDemo ? demoProvider : gmailProvider
      const result = await provider.send({
        from: email.inbox.email,
        to: email.recipient.email,
        replyTo: email.messageSet.replyTo ?? email.inbox.email,
        subject: resolvedSubject,
        body: resolvedBody,
        signature: resolvedSignature,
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
        await prisma.recipient.update({
          where: { id: email.recipientId },
          data: { lastReceived: new Date() },
        })
        await prisma.activityLog.create({
          data: {
            message: `Sent (${isDemo ? 'demo' : 'gmail'}): ${email.inbox.email} → ${email.recipient.email} | "${resolvedSubject}"`,
            level: 'info',
            category: 'system',
          },
        })
        sent++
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

  const archivedPlans = await syncCompletedSchedulePlans(prisma).catch(() => 0)
  return { processed: due.length, sent, failed, recovered: stuckReset.count, archivedPlans }
}
