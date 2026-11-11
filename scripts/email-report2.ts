import { PrismaClient } from '@prisma/client'
const prisma = new PrismaClient()

async function main() {
  const plans = await prisma.schedulePlan.findMany({ include: { client: true, group: true }, orderBy: { createdAt: 'desc' } })
  const allEmails = await prisma.scheduledEmail.groupBy({ by: ['schedulePlanId','status'], _count: { id: true } })
  
  const failed = await prisma.scheduledEmail.findMany({
    where: { status: 'Failed' },
    include: { inbox: true, recipient: true, messageSet: true },
    orderBy: { scheduledAt: 'asc' },
  })

  type PlanStat = { sent:number, failed:number, scheduled:number, name:string, client:string, group:string, date:string }
  const planMap: Record<string, PlanStat> = {}
  for (const p of plans) {
    planMap[p.id] = { name: p.name, client: p.client.name, group: p.group?.name||'', date: p.createdAt.toISOString().split('T')[0], sent:0, failed:0, scheduled:0 }
  }
  for (const e of allEmails) {
    if (!e.schedulePlanId) continue
    if (!planMap[e.schedulePlanId]) continue
    if (e.status === 'Sent') planMap[e.schedulePlanId].sent += e._count.id
    if (e.status === 'Failed') planMap[e.schedulePlanId].failed += e._count.id
    if (e.status === 'Scheduled') planMap[e.schedulePlanId].scheduled += e._count.id
  }

  console.log('PLAN BREAKDOWN:')
  for (const p of Object.values(planMap)) {
    console.log(JSON.stringify({ client: p.client, group: p.group, plan: p.name, date: p.date, sent: p.sent, failed: p.failed, pending: p.scheduled }))
  }

  console.log('\nFAILED EMAILS (grouped by error):')
  const errGroups: Record<string, { from:string, count:number, error:string }> = {}
  for (const f of failed) {
    const key = (f.errorMessage||'unknown').substring(0,100)
    if (!errGroups[key]) errGroups[key] = { from: f.inbox.email, count: 0, error: key }
    errGroups[key].count++
  }
  console.log(JSON.stringify(Object.values(errGroups), null, 2))
}
main().catch(console.error).finally(async () => { await prisma.$disconnect() })

