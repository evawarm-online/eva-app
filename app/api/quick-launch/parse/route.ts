import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { parseQuickLaunchWorkbook } from '@/lib/quickLaunchXlsxParser'

async function extractWorkbookBuffer(req: Request): Promise<Buffer | null> {
  const contentType = req.headers.get('content-type') || ''
  if (contentType.includes('multipart/form-data')) {
    const formData = await req.formData()
    const file = formData.get('file')
    if (!file || !(file instanceof File)) return null
    const arrayBuf = await file.arrayBuffer()
    return Buffer.from(arrayBuf)
  }

  const body = await req.json()
  if (typeof body?.fileBase64 === 'string' && body.fileBase64.trim()) {
    return Buffer.from(body.fileBase64.trim(), 'base64')
  }
  return null
}

export async function POST(req: Request) {
  try {
    const buffer = await extractWorkbookBuffer(req)
    if (!buffer || buffer.length === 0) {
      return NextResponse.json({ error: 'No .xlsx file provided.' }, { status: 400 })
    }

    const parsed = parseQuickLaunchWorkbook(buffer)
    const errors = [...parsed.errors]
    const warnings = [...parsed.warnings]

    let clientId: string | null = null
    let clientExists = false
    let groupId: string | null = null
    let groupExists = false

    if (parsed.campaign?.clientName) {
      const clients = await prisma.client.findMany({
        select: { id: true, name: true },
      })
      const targetClient = parsed.campaign.clientName.trim().toLowerCase()
      const matchedClient = clients.find(c => c.name.trim().toLowerCase() === targetClient)
      if (matchedClient) {
        clientId = matchedClient.id
        clientExists = true

        if (parsed.campaign.groupName) {
          const groups = await prisma.group.findMany({
            where: { clientId: matchedClient.id },
            select: { id: true, name: true },
          })
          const targetGroup = parsed.campaign.groupName.trim().toLowerCase()
          const matchedGroup = groups.find(g => g.name.trim().toLowerCase() === targetGroup)
          if (matchedGroup) {
            groupId = matchedGroup.id
            groupExists = true
          }
        }
      } else {
        errors.push(`Client "${parsed.campaign.clientName}" does not exist in Evawarm. Create the client on the Clients page first.`)
      }
    }

    // Check mapped inboxes against DB
    const allDbInboxes = parsed.inboxes.length > 0
      ? await prisma.inbox.findMany({
          select: {
            id: true,
            email: true,
            provider: true,
            connectionStatus: true,
            status: true,
            defaultMessageSet: { select: { id: true, name: true, subject: true } },
          },
        })
      : []

    const inboxByEmail = new Map(allDbInboxes.map(i => [i.email.trim().toLowerCase(), i]))

    const enrichedInboxes = parsed.inboxes.map(ix => {
      const dbInbox = inboxByEmail.get(ix.email.trim().toLowerCase())
      if (!dbInbox) {
        errors.push(`Inbox "${ix.email}" was not found in Evawarm. Add and connect it on the Inboxes page first.`)
        return {
          ...ix,
          existsInDb: false,
          inboxId: null,
          provider: null,
          connectionStatus: 'missing',
          status: 'missing',
          contentName: null,
          contentSubject: null,
        }
      }
      if (dbInbox.connectionStatus === 'disconnected' || dbInbox.status !== 'active') {
        errors.push(`Inbox "${ix.email}" is ${dbInbox.connectionStatus === 'disconnected' ? 'disconnected' : 'inactive'} and cannot send.`)
      }
      if (!dbInbox.defaultMessageSet) {
        errors.push(`Inbox "${ix.email}" has no content assigned. Assign content to it on the Inboxes page first.`)
      }
      return {
        ...ix,
        contentName: dbInbox.defaultMessageSet?.name ?? null,
        contentSubject: dbInbox.defaultMessageSet?.subject ?? null,
        existsInDb: true,
        inboxId: dbInbox.id,
        provider: dbInbox.provider,
        connectionStatus: dbInbox.connectionStatus,
        status: dbInbox.status,
      }
    })

    const preview = {
      campaign: parsed.campaign,
      recipientLists: parsed.recipientLists,
      inboxes: enrichedInboxes,
      slots: parsed.slots,
      totalEmails: parsed.totalEmails,
      dbCheck: {
        clientExists,
        clientId,
        groupExists,
        groupId,
        groupWillAutoCreate: clientExists && !groupExists && Boolean(parsed.campaign?.groupName),
      },
    }

    return NextResponse.json({
      valid: errors.length === 0,
      errors,
      warnings,
      preview,
    })
  } catch (e) {
    console.error('Quick Launch parse error:', e)
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
