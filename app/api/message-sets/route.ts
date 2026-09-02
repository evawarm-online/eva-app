import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET() {
  try {
    const sets = await prisma.messageSet.findMany({
      orderBy: { createdAt: 'desc' },
    })
    return NextResponse.json(sets)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { name, subject, message, replyTo } = body
    if (!name || !subject || !message) {
      return NextResponse.json({ error: 'name, subject, and message are required' }, { status: 400 })
    }
    const set = await prisma.messageSet.create({
      data: { name, subject, message, replyTo: replyTo || null, status: 'active' },
    })
    await prisma.activityLog.create({ data: { message: `Message set created: ${name}`, level: 'info' } })
    return NextResponse.json(set, { status: 201 })
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
