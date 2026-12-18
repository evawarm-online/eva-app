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

// GET /api/auth/gmail?inboxId=xxx&returnTo=/teams/yyy — generates OAuth URL and redirects
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const inboxId = searchParams.get('inboxId') || ''
  const rawReturnTo = searchParams.get('returnTo') || ''
  const returnTo = rawReturnTo.startsWith('/') && !rawReturnTo.startsWith('//') ? rawReturnTo : '/inboxes'

  if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
    return NextResponse.json(
      { error: 'Gmail OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env' },
      { status: 503 }
    )
  }

  const oauth2Client = getOAuth2Client()
  const state = returnTo !== '/inboxes' ? JSON.stringify({ inboxId, returnTo }) : inboxId

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent', // CRITICAL: forces Google to always issue a refresh_token
                       // Without this, reconnecting an already-authorized account
                       // skips the refresh token → 'No refresh token is set' errors
    scope: [
      'https://www.googleapis.com/auth/gmail.send',
      'https://www.googleapis.com/auth/userinfo.email',
    ],
    state,
  })

  return NextResponse.redirect(authUrl)
}
