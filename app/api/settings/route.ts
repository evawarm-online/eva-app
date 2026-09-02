import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET() {
  try {
    let settings = await prisma.appSettings.findUnique({ where: { id: 'singleton' } })
    if (!settings) {
      settings = await prisma.appSettings.create({
        data: { id: 'singleton', timezone: 'Asia/Kolkata', emailProvider: 'demo', schedulerActive: true },
      })
    }
    return NextResponse.json(settings)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

export async function PUT(req: Request) {
  try {
    const body = await req.json()
    const settings = await prisma.appSettings.upsert({
      where: { id: 'singleton' },
      update: body,
      create: { id: 'singleton', ...body },
    })
    await prisma.activityLog.create({ data: { message: 'Settings updated', level: 'info' } })
    return NextResponse.json(settings)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
