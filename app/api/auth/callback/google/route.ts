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
function parseOAuthState(rawState: string | null): { inboxId: string; returnTo: string } {
  if (!rawState) return { inboxId: '', returnTo: '/inboxes' }
  if (rawState.startsWith('{')) {
    try {
      const parsed = JSON.parse(rawState) as { inboxId?: string; returnTo?: string }
      const rt = parsed.returnTo && parsed.returnTo.startsWith('/') && !parsed.returnTo.startsWith('//')
        ? parsed.returnTo
        : '/inboxes'
      return { inboxId: parsed.inboxId || '', returnTo: rt }
    } catch {
      return { inboxId: rawState, returnTo: '/inboxes' }
    }
  }
  return { inboxId: rawState, returnTo: '/inboxes' }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const code = searchParams.get('code')
  const { inboxId, returnTo } = parseOAuthState(searchParams.get('state'))
  const error = searchParams.get('error')

  // Use NEXTAUTH_URL (set to the public Render URL in production) for redirects.
  // req.url base resolves to Render's internal localhost:10000, so we must NOT use it.
  // APP_BASE_URL is a dev localtunnel override; NEXTAUTH_URL is the canonical public URL.
  const baseUrl = (process.env.NEXTAUTH_URL || process.env.APP_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
  const targetUrl = `${baseUrl}${returnTo}`

  if (error) {
    return NextResponse.redirect(
      `${targetUrl}?error=${encodeURIComponent('Google OAuth denied: ' + error)}`
    )
  }

  if (!code) {
    return NextResponse.redirect(`${targetUrl}?error=No+authorization+code+received`)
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
      // Safety check: if Google didn't return a refresh_token, the inbox will fail in 1 hour.
      // This should not happen with prompt=consent, but guard against it anyway.
      if (!tokens.refresh_token) {
        await prisma.activityLog.create({
          data: {
            message: `OAuth warning: No refresh_token returned for ${gmailEmail}. Inbox not connected. Try reconnecting.`,
            level: 'warning',
            category: 'system_error',
          },
        })
        return NextResponse.redirect(
          `${targetUrl}?error=${encodeURIComponent(`No refresh token received for ${gmailEmail}. Please try reconnecting — click "Connect Gmail" again and accept all permissions.`)}`
        )
      }

      // Update the specific inbox with OAuth tokens
      const inbox = await prisma.inbox.findUnique({ where: { id: inboxId } })
      if (inbox) {
        if (inbox.email !== gmailEmail) {
          return NextResponse.redirect(
            `${targetUrl}?error=${encodeURIComponent(`Email mismatch: authorized ${gmailEmail} but inbox is ${inbox.email}`)}`
          )
        }
        await prisma.inbox.update({
          where: { id: inboxId },
          data: {
            oauthTokenJson: JSON.stringify(tokens),
            connectionStatus: 'connected',
            connectedAt: new Date(),
            lastChecked: new Date(),
            provider: 'gmail',
          },
        })
        await prisma.activityLog.create({
          data: { message: `Gmail OAuth connected: ${gmailEmail}`, level: 'info', category: 'user_action' },
        })
      }
    }

    return NextResponse.redirect(`${targetUrl}?success=Gmail+connected+successfully`)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('OAuth callback error:', message)
    return NextResponse.redirect(
      `${targetUrl}?error=${encodeURIComponent('OAuth error: ' + message)}`
    )
  }
}
