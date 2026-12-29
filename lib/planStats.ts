import { Prisma, type PrismaClient } from '@prisma/client'

export interface PlanStats {
  planId: string
  total: number
  Scheduled: number
  Processing: number
  Sent: number
  Failed: number
  Cancelled: number
  opens: number
  inboxCount: number
  firstSlot: Date | null
  lastSlot: Date | null
  lastUpdated: Date | null
}

/**
 * Per-plan email totals, counted by Postgres in one query.
 * Plans can hold thousands of emails, so never load the rows just to count them.
 * Plans without emails are absent from the map.
 */
export async function getPlanStats(prisma: PrismaClient, planIds: string[]): Promise<Map<string, PlanStats>> {
  if (planIds.length === 0) return new Map()
  const rows = await prisma.$queryRaw<PlanStats[]>`
    SELECT "schedulePlanId" AS "planId",
           COUNT(*)::int AS "total",
           (COUNT(*) FILTER (WHERE "status" = 'Scheduled'))::int  AS "Scheduled",
           (COUNT(*) FILTER (WHERE "status" = 'Processing'))::int AS "Processing",
           (COUNT(*) FILTER (WHERE "status" = 'Sent'))::int       AS "Sent",
           (COUNT(*) FILTER (WHERE "status" = 'Failed'))::int     AS "Failed",
           (COUNT(*) FILTER (WHERE "status" = 'Cancelled'))::int  AS "Cancelled",
           (COUNT(*) FILTER (WHERE "openCount" > 0))::int         AS "opens",
           COUNT(DISTINCT "inboxId")::int AS "inboxCount",
           MIN("scheduledAt") AS "firstSlot",
           MAX("scheduledAt") AS "lastSlot",
           MAX("updatedAt")   AS "lastUpdated"
    FROM "ScheduledEmail"
    WHERE "schedulePlanId" IN (${Prisma.join(planIds)})
    GROUP BY "schedulePlanId"`
  return new Map(rows.map(r => [r.planId, r]))
}

export interface PlanRecipientList {
  planId: string
  id: string
  name: string
  description: string | null
}

/** The distinct recipient lists each plan sends to. */
export async function getPlanRecipientLists(prisma: PrismaClient, planIds: string[]): Promise<PlanRecipientList[]> {
  if (planIds.length === 0) return []
  return prisma.$queryRaw<PlanRecipientList[]>`
    SELECT DISTINCT e."schedulePlanId" AS "planId", l."id", l."name", l."description"
    FROM "ScheduledEmail" e
    JOIN "Recipient" r     ON r."id" = e."recipientId"
    JOIN "RecipientList" l ON l."id" = r."recipientListId"
    WHERE e."schedulePlanId" IN (${Prisma.join(planIds)})
    ORDER BY l."name"`
}
