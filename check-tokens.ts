import { PrismaClient } from '@prisma/client'
const p = new PrismaClient()
async function main() {
  const inboxes = await p.inbox.findMany({
    select: { email: true, connectionStatus: true, provider: true, oauthTokenJson: true }
  })
  for (const ix of inboxes) {
    const hasToken = !!ix.oauthTokenJson
    let hasRefreshToken = false
    if (ix.oauthTokenJson) {
      try {
        const t = JSON.parse(ix.oauthTokenJson)
        hasRefreshToken = !!t.refresh_token
      } catch {}
    }
    console.log(`${ix.email} | ${ix.provider} | ${ix.connectionStatus} | token:${hasToken} | refresh:${hasRefreshToken}`)
  }
}
main().finally(() => p.$disconnect())
