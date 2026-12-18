import type { PrismaClient } from '@prisma/client'

/**
 * Automatically archives any active SchedulePlan whose scheduled emails have all
 * reached a terminal non-failed state (Sent or Cancelled only: 0 Scheduled,
 * 0 Processing, 0 Failed).
 */
export async function syncCompletedSchedulePlans(prisma: PrismaClient): Promise<number> {
  const activePlans = await prisma.schedulePlan.findMany({
    where: { archived: false },
    select: {
      id: true,
      scheduledEmails: {
        select: { status: true },
      },
    },
  })

  let archivedCount = 0
  for (const plan of activePlans) {
    const emails = plan.scheduledEmails
    if (emails.length === 0) continue

    const hasPendingOrFailed = emails.some(
      e => e.status === 'Scheduled' || e.status === 'Processing' || e.status === 'Failed'
    )
    if (hasPendingOrFailed) continue

    const hasSent = emails.some(e => e.status === 'Sent')
    await prisma.schedulePlan.update({
      where: { id: plan.id },
      data: {
        archived: true,
        status: hasSent ? 'Sent' : 'Cancelled',
      },
    })
    archivedCount++
  }

  return archivedCount
}
