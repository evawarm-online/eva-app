import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

// This route is called by Vercel Cron every minute (configured in vercel.json)
// It replaces the local worker/scheduler.ts for production
// Auth: Vercel sets the Authorization header automatically for cron jobs
export async function GET(req: Request) {
  // Basic security: only allow Vercel cron calls (or local dev)
  const authHeader = req.headers.get('authorization')
  if (
    process.env.NODE_ENV === 'production' &&
    authHeader !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const settings = await prisma.appSettings.findUnique({ where: { id: 'singleton' } })
    if (!settings?.schedulerActive) {
      return NextResponse.json({ skipped: true, reason: 'Scheduler is paused' })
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
      take: 20, // process max 20 per cron cycle
    })

    if (due.length === 0) {
      return NextResponse.json({ processed: 0, message: 'No emails due' })
    }

    let sent = 0
    let failed = 0

    for (const email of due) {
      // Idempotency: only proceed if we can atomically claim this email
      const updated = await prisma.scheduledEmail.updateMany({
        where: { id: email.id, status: 'Scheduled' },
        data: { status: 'Processing', attempts: { increment: 1 } },
      })
      if (updated.count === 0) continue

      try {
        // For Demo inboxes: mark as sent with a simulated body
        if (email.inbox.isDemo || email.inbox.provider === 'demo') {
          const generatedBody = `[DEMO SENT at ${now.toISOString()}]\n\n${email.messageSet.message}`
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
            },
          })
          sent++
        } else if (email.inbox.provider === 'gmail' && email.inbox.oauthTokenJson) {
          // Gmail OAuth sending — reuse GmailEmailProvider logic inline
          const { google } = await import('googleapis')
          const tokenData = JSON.parse(email.inbox.oauthTokenJson)
          const oauth2Client = new google.auth.OAuth2(
            process.env.GOOGLE_CLIENT_ID,
            process.env.GOOGLE_CLIENT_SECRET,
            process.env.GOOGLE_REDIRECT_URI
          )
          oauth2Client.setCredentials(tokenData)

          // Auto-refresh if token expired
          if (tokenData.expiry_date && Date.now() > tokenData.expiry_date - 60000) {
            try {
              const { credentials } = await oauth2Client.refreshAccessToken()
              oauth2Client.setCredentials(credentials)
              await prisma.inbox.update({
                where: { id: email.inboxId },
                data: { oauthTokenJson: JSON.stringify(credentials) },
              })
            } catch (refreshErr: unknown) {
              const refreshMsg = refreshErr instanceof Error ? refreshErr.message : String(refreshErr)
              // Mark inbox as disconnected so UI shows Reconnect Gmail
              await prisma.inbox.update({
                where: { id: email.inboxId },
                data: { connectionStatus: 'disconnected', lastChecked: new Date() },
              }).catch(() => {})
              throw new Error(
                refreshMsg.includes('invalid_grant')
                  ? `Gmail authorization revoked for ${email.inbox.email}. Reconnect via Inboxes.`
                  : `Token refresh failed: ${refreshMsg}`
              )
            }
          }

          const gmail = google.gmail({ version: 'v1', auth: oauth2Client })
          const appBase = process.env.APP_BASE_URL || ''
          const trackingPixel = appBase
            ? `<img src="${appBase}/api/track?id=${email.id}" width="1" height="1" style="display:none" />`
            : ''
          const htmlBody = `<div>${email.messageSet.message.replace(/\n/g, '<br/>')}</div>${trackingPixel}`
          const rawMessage = [
            `From: ${email.inbox.email}`,
            `To: ${email.recipient.email}`,
            email.messageSet.replyTo ? `Reply-To: ${email.messageSet.replyTo}` : '',
            `Subject: ${email.messageSet.subject}`,
            'MIME-Version: 1.0',
            'Content-Type: text/html; charset=utf-8',
            '',
            htmlBody,
          ].filter(Boolean).join('\r\n')

          const encoded = Buffer.from(rawMessage).toString('base64url')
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
            },
          })
          sent++
        } else {
          // No valid provider configured
          await prisma.scheduledEmail.update({
            where: { id: email.id },
            data: { status: 'Failed', errorMessage: 'No valid email provider or missing OAuth token' },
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
          },
        })
        failed++
      }
    }

    return NextResponse.json({ processed: due.length, sent, failed })
  } catch (e) {
    console.error('[CRON] Error:', e)
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
