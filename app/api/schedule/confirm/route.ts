import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { findUnauthorizedListNamesForRecipients, formatUnauthorizedListsError } from '@/lib/recipientListAuth'

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { clientId, groupId, messageSetId, items } = body
    // items: Array<{ inboxId, recipientId, scheduledAt }>

    if (!items?.length) return NextResponse.json({ error: 'No items to schedule' }, { status: 400 })

    const recipientIds: string[] = Array.from(
      new Set(
        (items as Array<{ recipientId?: string }>)
          .map(item => item.recipientId)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
      )
    )
    const unauthorizedLists = await findUnauthorizedListNamesForRecipients(prisma, recipientIds)
    if (unauthorizedLists.length > 0) {
      return NextResponse.json(
        { error: formatUnauthorizedListsError(unauthorizedLists, 'schedule') },
        { status: 400 }
      )
    }

    // Use createMany (single SQL INSERT) instead of $transaction([...array]).
    // $transaction with an array uses Prisma's interactive transaction protocol,
    // which is incompatible with PgBouncer in transaction pooling mode (Supabase port 6543).
    const batchCreatedAt = new Date()
    await prisma.scheduledEmail.createMany({
      data: items.map((item: { inboxId: string; recipientId: string; scheduledAt: string }) => ({
        clientId,
        groupId: groupId || null,
        inboxId: item.inboxId,
        recipientId: item.recipientId,
        messageSetId,
        scheduledAt: new Date(item.scheduledAt),
        status: 'Scheduled',
        createdAt: batchCreatedAt,
      })),
    })

    // Fetch the IDs of the records we just created (same createdAt timestamp used as anchor)
    const created = await prisma.scheduledEmail.findMany({
      where: { clientId, messageSetId, createdAt: batchCreatedAt },
      select: { id: true },
    })

    await prisma.activityLog.create({
      data: { message: `${created.length} email(s) scheduled`, level: 'info' },
    })

    return NextResponse.json({ created: created.length, ids: created.map(e => e.id) }, { status: 201 })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
