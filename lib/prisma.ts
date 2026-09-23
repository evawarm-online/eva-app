import { PrismaClient } from '@prisma/client'

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

// Neon free tier auto-suspends after 5 min of inactivity.
// connection_timeout=30 gives it time to wake up.
// pool_timeout=30 avoids premature "no connections" errors on cold starts.
function makePrismaClient() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL environment variable is not set')

  return new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
    datasources: {
      db: {
        url: url.includes('?')
          ? url + '&connection_timeout=30&pool_timeout=30'
          : url + '?connection_timeout=30&pool_timeout=30',
      },
    },
  })
}

export const prisma = globalForPrisma.prisma ?? makePrismaClient()

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma
