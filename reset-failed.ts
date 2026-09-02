import { PrismaClient } from '@prisma/client'
const p = new PrismaClient()
async function main() {
  // Reset all Failed emails to Scheduled so the new worker can retry them
  const result = await p.scheduledEmail.updateMany({
    where: { status: 'Failed' },
    data: { status: 'Scheduled', scheduledAt: new Date(), errorMessage: null }
  })
  console.log(`Reset ${result.count} failed email(s) to Scheduled`)
}
main().finally(() => p.$disconnect())
