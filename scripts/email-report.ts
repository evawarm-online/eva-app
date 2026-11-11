import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient()

async function main() {
  const statusBreakdown = await prisma.scheduledEmail.groupBy({
    by: ['status'],
    _count: { id: true },
    orderBy: { _count: { id: 'desc' } },
  })

  const failed = await prisma.scheduledEmail.findMany({
    where: { status: 'Failed' },
    include: { inbox: true, recipient: true, messageSet: true, schedulePlan: true },
    orderBy: { scheduledAt: 'asc' },
  })

  const pending = await prisma.scheduledEmail.findMany({
    where: { status: 'Scheduled' },
    include: { inbox: true, recipient: true, schedulePlan: true },
    orderBy: { scheduledAt: 'asc' },
    take: 20,
  })

  const sentByPlan = await prisma.scheduledEmail.groupBy({
    by: ['schedulePlanId', 'status'],
    _count: { id: true },
  })

  const plans = await prisma.schedulePlan.findMany({
    include: { client: true, group: true },
    orderBy: { createdAt: 'desc' },
  })

  const logs = await prisma.activityLog.findMany({
    orderBy: { createdAt: 'desc' },
    take: 30,
  })

  console.log('\n===== STATUS BREAKDOWN =====')
  console.log(JSON.stringify(statusBreakdown, null, 2))

  console.log('\n===== ALL PLANS =====')
  console.log(JSON.stringify(plans, null, 2))

  console.log('\n===== SENT/FAIL PER PLAN =====')
  console.log(JSON.stringify(sentByPlan, null, 2))

  console.log('\n===== FAILED EMAILS =====')
  console.log(JSON.stringify(failed.map(f => ({
    id: f.id,
    plan: f.schedulePlan?.name,
    from: f.inbox.email,
    to: f.recipient.email,
    subject: f.messageSet.subject,
    scheduledAt: f.scheduledAt,
    attempts: f.attempts,
    error: f.errorMessage,
  })), null, 2))

  console.log('\n===== PENDING EMAILS (first 20) =====')
  console.log(JSON.stringify(pending.map(p => ({
    plan: p.schedulePlan?.name,
    from: p.inbox.email,
    to: p.recipient.email,
    scheduledAt: p.scheduledAt,
    attempts: p.attempts,
  })), null, 2))

  console.log('\n===== RECENT ACTIVITY LOGS =====')
  console.log(JSON.stringify(logs.map(l => ({
    time: l.createdAt,
    level: l.level,
    message: l.message,
  })), null, 2))
}

main().catch(console.error).finally(() => prisma.$disconnect())

