import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

/**
 * POST /api/inboxes/verify
 *
 * Proactively checks every Gmail inbox by attempting a token refresh.
 * - If the token is still valid   → marks connectionStatus = 'connected'
 * - If the token is revoked/dead  → marks connectionStatus = 'disconnected'
 * - Demo inboxes are skipped (they never expire)
 *
 * Returns a summary: { checked, connected, disconnected, skipped }
 */
export async function POST(req: Request) {
  try {
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
      return NextResponse.json({ error: 'Gmail OAuth not configured' }, { status: 503 })
    }

    const { searchParams } = new URL(req.url)
    const teamMemberId = searchParams.get('teamMemberId')

    // Load Gmail inboxes (optionally scoped to a team member) that have an OAuth token stored
    const gmailInboxes = await prisma.inbox.findMany({
      where: {
        provider: 'gmail',
        oauthTokenJson: { not: null },
        ...(teamMemberId ? { teamMemberId } : {}),
      },
    })

    if (gmailInboxes.length === 0) {
      return NextResponse.json({ checked: 0, connected: 0, disconnected: 0, skipped: 0, details: [] })
    }

    const { google } = await import('googleapis')

    let connected = 0
    let disconnected = 0
    const details: { email: string; status: 'connected' | 'disconnected'; reason?: string }[] = []

    for (const inbox of gmailInboxes) {
      try {
        const tokenData = JSON.parse(inbox.oauthTokenJson!)
        const oauth2Client = new google.auth.OAuth2(
          process.env.GOOGLE_CLIENT_ID,
          process.env.GOOGLE_CLIENT_SECRET,
          process.env.GOOGLE_REDIRECT_URI
        )
        oauth2Client.setCredentials(tokenData)

        // Force a token refresh — this is the definitive test
        const { credentials } = await oauth2Client.refreshAccessToken()

        // Token is alive — save the refreshed token and mark connected
        await prisma.inbox.update({
          where: { id: inbox.id },
          data: {
            oauthTokenJson: JSON.stringify(credentials),
            connectionStatus: 'connected',
            ...(inbox.connectedAt ? {} : { connectedAt: new Date() }),
            lastChecked: new Date(),
          },
        })
        connected++
        details.push({ email: inbox.email, status: 'connected' })
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        const isRevoked = msg.includes('invalid_grant') || msg.includes('Token has been expired or revoked')

        // Mark inbox as disconnected
        await prisma.inbox.update({
          where: { id: inbox.id },
          data: { connectionStatus: 'disconnected', connectedAt: null, lastChecked: new Date() },
        })

        await prisma.activityLog.create({
          data: {
            message: `Inbox disconnected (verify check): ${inbox.email} — ${isRevoked ? 'Token revoked by Google' : msg}`,
            level: 'error',
            category: 'system_error',
          },
        })
        disconnected++
        details.push({ email: inbox.email, status: 'disconnected', reason: isRevoked ? 'Token revoked' : msg })
      }
    }

    return NextResponse.json({
      checked: gmailInboxes.length,
      connected,
      disconnected,
      skipped: 0,
      details,
    })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
