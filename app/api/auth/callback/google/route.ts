import { NextResponse } from 'next/server'
import { google } from 'googleapis'
import { prisma } from '@/lib/prisma'

function getOAuth2Client() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI || 'http://localhost:3000/api/auth/callback/google'
  )
}

// GET /api/auth/callback/google?code=...&state=inboxId
// Google redirects here after user authorizes
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const code = searchParams.get('code')
  const inboxId = searchParams.get('state')
  const error = searchParams.get('error')

  // Use APP_BASE_URL so redirects work correctly in production (Render)
  // req.url base resolves to internal localhost:10000 on Render
  const baseUrl = (process.env.APP_BASE_URL || process.env.NEXTAUTH_URL || 'http://localhost:3000').replace(/\/$/, '')

  if (error) {
    return NextResponse.redirect(
      `${baseUrl}/inboxes?error=${encodeURIComponent('Google OAuth denied: ' + error)}`
    )
  }

  if (!code) {
    return NextResponse.redirect(`${baseUrl}/inboxes?error=No+authorization+code+received`)
  }

  try {
    const oauth2Client = getOAuth2Client()
    const { tokens } = await oauth2Client.getToken(code)
    oauth2Client.setCredentials(tokens)

    // Get the user's email address to verify it matches the inbox
    const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client })
    const userInfo = await oauth2.userinfo.get()
    const gmailEmail = userInfo.data.email

    if (inboxId) {
      // Update the specific inbox with OAuth tokens
      const inbox = await prisma.inbox.findUnique({ where: { id: inboxId } })
      if (inbox) {
        if (inbox.email !== gmailEmail) {
          return NextResponse.redirect(
            `${baseUrl}/inboxes?error=${encodeURIComponent(`Email mismatch: authorized ${gmailEmail} but inbox is ${inbox.email}`)}`
          )
        }
        await prisma.inbox.update({
          where: { id: inboxId },
          data: {
            oauthTokenJson: JSON.stringify(tokens),
            connectionStatus: 'connected',
            lastChecked: new Date(),
            provider: 'gmail',
          },
        })
        await prisma.activityLog.create({
          data: { message: `Gmail OAuth connected: ${gmailEmail}`, level: 'info' },
        })
      }
    }

    return NextResponse.redirect(`${baseUrl}/inboxes?success=Gmail+connected+successfully`)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('OAuth callback error:', message)
    return NextResponse.redirect(
      `${baseUrl}/inboxes?error=${encodeURIComponent('OAuth error: ' + message)}`
    )
  }
}
