import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Keep server-only native modules external from the Next.js bundle
  serverExternalPackages: ['@prisma/client', 'prisma', 'node-cron'],
}

export default nextConfig
