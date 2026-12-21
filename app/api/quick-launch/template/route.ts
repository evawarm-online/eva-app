import { NextResponse } from 'next/server'
import { buildQuickLaunchTemplateBuffer } from '@/lib/quickLaunchTemplate'

export async function GET() {
  try {
    const buffer = buildQuickLaunchTemplateBuffer()
    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="evawarm-quick-launch-template.xlsx"',
        'Cache-Control': 'no-store',
      },
    })
  } catch (e) {
    console.error('Quick Launch template generation error:', e)
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
