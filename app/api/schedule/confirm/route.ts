import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { clientId, groupId, messageSetId, items } = body
    // items: Array<{ inboxId, recipientId, scheduledAt }>

    if (!items?.length) return NextResponse.json({ error: 'No items to schedule' }, { status: 400 })

    const created = await prisma.$transaction(
      items.map((item: { inboxId: string; recipientId: string; scheduledAt: string }) =>
        prisma.scheduledEmail.create({
          data: {
            clientId,
            groupId: groupId || null,
            inboxId: item.inboxId,
            recipientId: item.recipientId,
            messageSetId,
            scheduledAt: new Date(item.scheduledAt),
            status: 'Scheduled',
          },
        })
      )
    )

    await prisma.activityLog.create({
      data: { message: `${created.length} email(s) scheduled`, level: 'info' },
    })

    return NextResponse.json({ created: created.length, ids: created.map(e => e.id) }, { status: 201 })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
