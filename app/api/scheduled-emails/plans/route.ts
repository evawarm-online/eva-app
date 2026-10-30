import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

// GET /api/scheduled-emails/plans — returns distinct plan names for the filter dropdown
export async function GET() {
  try {
    const plans = await prisma.schedulePlan.findMany({
      select: { id: true, name: true },
      orderBy: { createdAt: 'desc' },
    })
    return NextResponse.json(plans)
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}

