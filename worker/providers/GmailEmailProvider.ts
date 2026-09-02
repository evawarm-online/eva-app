import type { EmailProvider, SendEmailParams, SendResult } from './EmailProvider'
import { PrismaClient } from '@prisma/client'
import { google } from 'googleapis'
import { buildHtmlBody, buildRawGmailMessage } from './emailBuilder'

const prisma = new PrismaClient()



export class GmailEmailProvider implements EmailProvider {
  async send(params: SendEmailParams): Promise<SendResult> {
    try {
      if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
        return {
          success: false,
          errorMessage: 'Gmail OAuth not configured: GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET missing in .env',
        }
      }

      // Load inbox + stored OAuth token from DB
      const inbox = await prisma.inbox.findUnique({ where: { email: params.from } })
      if (!inbox) {
        return { success: false, errorMessage: `Inbox not found: ${params.from}` }
      }
      if (!inbox.oauthTokenJson) {
        return {
          success: false,
          errorMessage: `No OAuth token for ${params.from}. Go to Inboxes → Connect Gmail.`,
        }
      }

      const storedToken = JSON.parse(inbox.oauthTokenJson) as {
        access_token?: string
        refresh_token?: string
        expiry_date?: number
      }

      if (!storedToken.refresh_token) {
        return {
          success: false,
          errorMessage: `No refresh token for ${params.from}. Disconnect and reconnect via Inboxes → Connect Gmail.`,
        }
      }

      // Set up OAuth2 client
      const oauth2Client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET,
        process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/api/auth/callback/google'
      )
      oauth2Client.setCredentials(storedToken)

      // Force-refresh access token — this always gets a fresh one
      const { credentials } = await oauth2Client.refreshAccessToken()
      const accessToken = credentials.access_token

      if (!accessToken) {
        return { success: false, errorMessage: `Token refresh returned no access token for ${params.from}` }
      }

      // Persist refreshed token back to DB
      await prisma.inbox.update({
        where: { email: params.from },
        data: {
          oauthTokenJson: JSON.stringify(credentials),
          lastChecked: new Date(),
          connectionStatus: 'connected',
        },
      })

      // Build HTML email with tracking pixel embedded
      const htmlBody = buildHtmlBody(params.body, params.scheduledEmailId)
      const rawMessage = buildRawGmailMessage({
        from: params.from,
        to: params.to,
        replyTo: params.replyTo || params.from,
        subject: params.subject,
        htmlBody,
      })

      // Use Gmail REST API directly (no nodemailer — avoids SMTP auth issues)
      oauth2Client.setCredentials(credentials)
      const gmail = google.gmail({ version: 'v1', auth: oauth2Client })

      await gmail.users.messages.send({
        userId: 'me',
        requestBody: { raw: rawMessage },
      })

      return { success: true }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      return { success: false, errorMessage: `Gmail send failed: ${message}` }
    }
  }

  async checkConnection(email: string): Promise<boolean> {
    try {
      const inbox = await prisma.inbox.findUnique({ where: { email } })
      if (!inbox?.oauthTokenJson) return false

      const token = JSON.parse(inbox.oauthTokenJson)
      const oauth2Client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET
      )
      oauth2Client.setCredentials(token)
      const { credentials } = await oauth2Client.refreshAccessToken()

      await prisma.inbox.update({
        where: { email },
        data: {
          oauthTokenJson: JSON.stringify(credentials),
          lastChecked: new Date(),
          connectionStatus: 'connected',
        },
      })
      return true
    } catch {
      await prisma.inbox.update({
        where: { email },
        data: { connectionStatus: 'disconnected', lastChecked: new Date() },
      }).catch(() => {})
      return false
    }
  }
}
