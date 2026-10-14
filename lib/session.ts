/**
 * lib/session.ts
 *
 * Lightweight session helpers using Web Crypto API.
 * Works in both Node.js runtime (API routes) and Edge runtime (middleware).
 * Token: base64url(payload) + "." + base64url(HMAC-SHA256)
 * Cookie name: auth_session
 */

export const COOKIE_NAME = 'auth_session'
const SESSION_MS = 24 * 60 * 60 * 1000 // 24 hours

const enc = new TextEncoder()
const dec = new TextDecoder()

function toBase64url(buf: ArrayBuffer): string {
  return Buffer.from(buf).toString('base64url')
}

function fromBase64url(str: string): ArrayBuffer {
  return Buffer.from(str, 'base64url').buffer as ArrayBuffer
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret).buffer as ArrayBuffer,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  )
}

/** Create a signed session token */
export async function createSessionToken(username: string): Promise<string> {
  const secret = process.env.NEXTAUTH_SECRET || 'fallback-dev-secret'
  const payload = toBase64url(
    enc.encode(JSON.stringify({ user: username, exp: Date.now() + SESSION_MS })).buffer as ArrayBuffer
  )
  const key = await hmacKey(secret)
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload).buffer as ArrayBuffer)
  return `${payload}.${toBase64url(sig)}`
}

/** Verify token — returns username or null if invalid/expired */
export async function verifySessionToken(token: string): Promise<string | null> {
  try {
    const secret = process.env.NEXTAUTH_SECRET || 'fallback-dev-secret'
    const dot = token.lastIndexOf('.')
    if (dot < 0) return null
    const payload = token.slice(0, dot)
    const sig = token.slice(dot + 1)

    const key = await hmacKey(secret)
    const valid = await crypto.subtle.verify(
      'HMAC', key,
      fromBase64url(sig),
      enc.encode(payload).buffer as ArrayBuffer
    )
    if (!valid) return null

    const data = JSON.parse(dec.decode(fromBase64url(payload)))
    if (!data.exp || Date.now() > data.exp) return null
    return data.user as string
  } catch {
    return null
  }
}
