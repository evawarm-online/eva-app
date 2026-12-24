import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

// Demo connect: mark inbox as demo_connected
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const now = new Date()
    const inbox = await prisma.inbox.update({
      where: { id },
      data: { connectionStatus: 'demo_connected', connectedAt: now, lastChecked: now, provider: 'demo' },
    })
    await prisma.activityLog.create({
      data: {
        message: `Demo connected: ${inbox.email}`,
        level: 'info',
        category: 'user_action',
      },
    })
    return NextResponse.json(inbox)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
