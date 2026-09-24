import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

/**
 * Create a Prisma client configured for Supabase connection pooling.
 *
 * DATABASE_URL  — PgBouncer pooler URL (port 6543) with pgbouncer=true
 *                 Used for all runtime queries in serverless/edge functions.
 * DIRECT_URL    — Direct Supabase URL (port 5432) without pgBouncer
 *                 Used by Prisma for migrations (set in schema.prisma as directUrl).
 *
 * Supabase free tier auto-suspends after inactivity.
 * connection_timeout=30 lets the pooler wait for the DB to wake up.
 * pool_timeout=30 avoids premature "no connections available" errors on cold starts.
 *
 * NOTE: We only append these params if they are not already present, to avoid
 * malformed URLs from double-appending on repeated imports.
 */
function addParam(url: string, param: string): string {
  return url.includes(param) ? url : url + (url.includes('?') ? '&' : '?') + param
}

function makePrismaClient() {
  const rawUrl = process.env.DATABASE_URL
  if (!rawUrl) throw new Error('DATABASE_URL environment variable is not set')

  let url = rawUrl
  url = addParam(url, 'connection_timeout=30')
  url = addParam(url, 'pool_timeout=30')

  return new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
    datasources: {
      db: { url },
    },
  })
}

export const prisma = globalForPrisma.prisma ?? makePrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma
