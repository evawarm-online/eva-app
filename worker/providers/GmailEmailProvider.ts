import type { EmailProvider, SendEmailParams, SendResult } from './EmailProvider'
import { PrismaClient } from '@prisma/client'
import { google } from 'googleapis'
import { buildHtmlBody, buildRawGmailMessage } from './emailBuilder'

export class GmailEmailProvider implements EmailProvider {
  private prisma: PrismaClient

  constructor(prismaClient?: PrismaClient) {
    this.prisma = prismaClient ?? new PrismaClient()
  }

  async send(params: SendEmailParams): Promise<SendResult> {
    try {
      if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
        return {
          success: false,
          errorMessage: 'Gmail OAuth not configured: GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET missing in .env',
        }
      }

      // Load inbox + stored OAuth token from DB
      const inbox = await this.prisma.inbox.findUnique({ where: { email: params.from } })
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
      let credentials: import('googleapis').Auth.Credentials
      try {
        const refreshResult = await oauth2Client.refreshAccessToken()
        credentials = refreshResult.credentials
      } catch (refreshErr: unknown) {
        const msg = refreshErr instanceof Error ? refreshErr.message : String(refreshErr)
        // Mark inbox as disconnected so UI shows "Reconnect Gmail"
        await this.prisma.inbox.update({
          where: { email: params.from },
          data: { connectionStatus: 'disconnected', lastChecked: new Date() },
        }).catch(() => {})
        const isRevoked = msg.includes('invalid_grant') || msg.includes('Token has been expired')
        return {
          success: false,
          errorMessage: isRevoked
            ? `Gmail authorization revoked for ${params.from}. Please reconnect via Inboxes → Reconnect Gmail.`
            : `Token refresh failed for ${params.from}: ${msg}`,
        }
      }

      const accessToken = credentials.access_token
      if (!accessToken) {
        return { success: false, errorMessage: `Token refresh returned no access token for ${params.from}` }
      }

      // Persist refreshed token back to DB
      await this.prisma.inbox.update({
        where: { email: params.from },
        data: {
          oauthTokenJson: JSON.stringify(credentials),
          lastChecked: new Date(),
          connectionStatus: 'connected',
        },
      })

      // Build HTML email with tracking pixel and optional signature embedded
      const htmlBody = buildHtmlBody(params.body, params.scheduledEmailId, params.signature)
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

      return { success: true, generatedBody: htmlBody }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      return { success: false, errorMessage: `Gmail send failed: ${message}` }
    }
  }

  async checkConnection(email: string): Promise<boolean> {
    try {
      const inbox = await this.prisma.inbox.findUnique({ where: { email } })
      if (!inbox?.oauthTokenJson) return false

      const token = JSON.parse(inbox.oauthTokenJson)
      const oauth2Client = new google.auth.OAuth2(
        process.env.GOOGLE_CLIENT_ID,
        process.env.GOOGLE_CLIENT_SECRET
      )
      oauth2Client.setCredentials(token)
      const { credentials } = await oauth2Client.refreshAccessToken()

      await this.prisma.inbox.update({
        where: { email },
        data: {
          oauthTokenJson: JSON.stringify(credentials),
          lastChecked: new Date(),
          connectionStatus: 'connected',
        },
      })
      return true
    } catch (err: unknown) {
      // Mark as disconnected — user will see Reconnect Gmail in UI
      const msg = err instanceof Error ? err.message : String(err)
      console.error(`[GmailProvider] checkConnection failed for ${email}: ${msg}`)
      await this.prisma.inbox.update({
        where: { email },
        data: { connectionStatus: 'disconnected', lastChecked: new Date() },
      }).catch(() => {})
      return false
    }
  }
}
