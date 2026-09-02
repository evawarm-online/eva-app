import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

// 1x1 transparent GIF pixel — hardcoded bytes, no file dependency
const PIXEL = Buffer.from(
  'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
  'base64'
)

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  try {
    const email = await prisma.scheduledEmail.findUnique({ where: { id } })
    if (email) {
      const isFirstOpen = !email.openedAt

      await prisma.scheduledEmail.update({
        where: { id },
        data: {
          openedAt: isFirstOpen ? new Date() : email.openedAt,
          openCount: { increment: 1 },
        },
      })

      // Update recipient lastReceived timestamp
      await prisma.recipient.update({
        where: { id: email.recipientId },
        data: { lastReceived: new Date() },
      }).catch(() => {})

      // Log first open only
      if (isFirstOpen) {
        await prisma.activityLog.create({
          data: {
            message: `📬 Email opened by ${email.recipientId} (emailId: ${id})`,
            level: 'info',
          },
        }).catch(() => {})
      }
    }
  } catch (err) {
    // Log but don't fail — always serve the pixel
    console.error('[TRACKING] Failed to record open:', err)
  }

  // Return the 1x1 transparent GIF with no-cache headers
  return new NextResponse(PIXEL, {
    status: 200,
    headers: {
      'Content-Type': 'image/gif',
      'Content-Length': String(PIXEL.length),
      'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      'Pragma': 'no-cache',
      'Expires': '0',
    },
  })
}
