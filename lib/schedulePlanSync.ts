import type { PrismaClient } from '@prisma/client'

/**
 * Automatically archives any active SchedulePlan whose scheduled emails have all
 * reached a terminal non-failed state (Sent or Cancelled only: 0 Scheduled,
 * 0 Processing, 0 Failed).
 */
export async function syncCompletedSchedulePlans(prisma: PrismaClient): Promise<number> {
  const unfinished = { status: { in: ['Scheduled', 'Processing', 'Failed'] } }

  const sent = await prisma.schedulePlan.updateMany({
    where: { archived: false, scheduledEmails: { some: { status: 'Sent' }, none: unfinished } },
    data: { archived: true, status: 'Sent' },
  })
  // Anything finished that is still active has no Sent email, so it was fully cancelled.
  const cancelled = await prisma.schedulePlan.updateMany({
    where: { archived: false, scheduledEmails: { some: {}, none: unfinished } },
    data: { archived: true, status: 'Cancelled' },
  })

  return sent.count + cancelled.count
}
