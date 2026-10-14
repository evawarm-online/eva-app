/**
 * lib/session.ts
 *
 * Lightweight HMAC-SHA256 session tokens.
 * Uses ONLY Web Crypto + btoa/atob — works in both Edge (middleware) and Node.js (API routes).
 * NO Buffer, NO Node.js-only APIs.
 */

export const COOKIE_NAME = 'auth_session'
const SESSION_MS = 24 * 60 * 60 * 1000 // 24 hours

const enc = new TextEncoder()
const dec = new TextDecoder()

/** base64url encode (no Buffer — works in Edge runtime) */
function toBase64url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let binary = ''
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '')
}

/** base64url decode (no Buffer — works in Edge runtime) */
function fromBase64url(str: string): ArrayBuffer {
  const base64 = str.replace(/-/g, '+').replace(/_/g, '/')
  const pad = (4 - (base64.length % 4)) % 4
  const padded = base64 + '='.repeat(pad)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return bytes.buffer as ArrayBuffer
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
  const payloadBuf = enc.encode(JSON.stringify({ user: username, exp: Date.now() + SESSION_MS }))
  const payload = toBase64url(payloadBuf.buffer as ArrayBuffer)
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
