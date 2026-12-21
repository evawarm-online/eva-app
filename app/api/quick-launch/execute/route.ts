import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { parseQuickLaunchWorkbook } from '@/lib/quickLaunchXlsxParser'
import { localToUtc } from '@/lib/scheduleEngine'
import { validateAuthorizationAttestation } from '@/lib/recipientListAuth'

interface ExecuteRequestInput {
  buffer: Buffer
  authorizationConfirmed: unknown
  authorizedClientName: unknown
  authorizedBy: unknown
}

async function parseExecuteRequest(req: Request): Promise<ExecuteRequestInput | null> {
  const contentType = req.headers.get('content-type') || ''
  if (contentType.includes('multipart/form-data')) {
    const formData = await req.formData()
    const file = formData.get('file')
    if (!file || !(file instanceof File)) return null
    const arrayBuf = await file.arrayBuffer()
    const rawConfirmed = formData.get('authorizationConfirmed') ?? formData.get('authorization_confirmed')
    return {
      buffer: Buffer.from(arrayBuf),
      authorizationConfirmed: rawConfirmed === 'true' || rawConfirmed === '1',
      authorizedClientName: formData.get('authorizedClientName') ?? formData.get('authorized_client_name'),
      authorizedBy: formData.get('authorizedBy') ?? formData.get('authorized_by'),
    }
  }

  const body = await req.json()
  if (typeof body?.fileBase64 !== 'string' || !body.fileBase64.trim()) {
    return null
  }
  return {
    buffer: Buffer.from(body.fileBase64.trim(), 'base64'),
    authorizationConfirmed: body.authorizationConfirmed ?? body.authorization_confirmed,
    authorizedClientName: body.authorizedClientName ?? body.authorized_client_name,
    authorizedBy: body.authorizedBy ?? body.authorized_by,
  }
}

export async function POST(req: Request) {
  try {
    const input = await parseExecuteRequest(req)
    if (!input || input.buffer.length === 0) {
      return NextResponse.json({ error: 'No .xlsx workbook file provided.' }, { status: 400 })
    }

    // 1. Validate client authorization attestation
    const authResult = validateAuthorizationAttestation({
      authorizationConfirmed: input.authorizationConfirmed,
      authorizedClientName: input.authorizedClientName,
      authorizedBy: input.authorizedBy,
    })
    if (!authResult.ok) {
      return NextResponse.json({ error: authResult.error }, { status: 400 })
    }

    // 2. Parse & validate workbook
    const parsed = parseQuickLaunchWorkbook(input.buffer)
    if (!parsed.valid || !parsed.campaign) {
      return NextResponse.json(
        { error: parsed.errors[0] || 'Workbook validation failed.', errors: parsed.errors },
        { status: 400 }
      )
    }

    if (parsed.totalEmails === 0) {
      return NextResponse.json({ error: 'No scheduled emails generated from workbook.' }, { status: 400 })
    }

    const { campaign } = parsed
    const tz = campaign.timezone || 'Asia/Kolkata'

    // 3. Verify Client exists & auto-create Group if missing
    const clients = await prisma.client.findMany({ select: { id: true, name: true } })
    const matchedClient = clients.find(
      c => c.name.trim().toLowerCase() === campaign.clientName.trim().toLowerCase()
    )
    if (!matchedClient) {
      return NextResponse.json(
        { error: `Client "${campaign.clientName}" does not exist. Create the client on the Clients page first.` },
        { status: 400 }
      )
    }

    const existingGroups = await prisma.group.findMany({
      where: { clientId: matchedClient.id },
      select: { id: true, name: true },
    })
    let group = existingGroups.find(
      g => g.name.trim().toLowerCase() === campaign.groupName.trim().toLowerCase()
    )
    if (!group) {
      group = await prisma.group.create({
        data: {
          name: campaign.groupName.trim(),
          clientId: matchedClient.id,
        },
        select: { id: true, name: true },
      })
    }

    // 4. Verify all mapped inboxes exist & are active/connected
    const allInboxes = await prisma.inbox.findMany({
      select: {
        id: true,
        email: true,
        clientId: true,
        groupId: true,
        defaultMessageSetId: true,
        connectionStatus: true,
        status: true,
      },
    })
    const inboxByEmail = new Map(allInboxes.map(i => [i.email.trim().toLowerCase(), i]))

    const missingInboxes: string[] = []
    const inactiveInboxes: string[] = []
    for (const ix of parsed.inboxes) {
      const dbInbox = inboxByEmail.get(ix.email.trim().toLowerCase())
      if (!dbInbox) {
        missingInboxes.push(ix.email)
      } else if (dbInbox.connectionStatus === 'disconnected' || dbInbox.status !== 'active') {
        inactiveInboxes.push(ix.email)
      }
    }
    if (missingInboxes.length > 0) {
      return NextResponse.json(
        { error: `Inbox(es) not found in Evawarm: ${missingInboxes.join(', ')}` },
        { status: 400 }
      )
    }
    if (inactiveInboxes.length > 0) {
      return NextResponse.json(
        { error: `Cannot schedule: ${inactiveInboxes.join(', ')} are disconnected or inactive.` },
        { status: 400 }
      )
    }

    // 5. Create missing MessageSet templates (contents[])
    const existingMessageSets = await prisma.messageSet.findMany({
      select: { id: true, name: true },
    })
    const messageSetByName = new Map(existingMessageSets.map(m => [m.name.trim().toLowerCase(), m]))
    const contentIdToMessageSetId = new Map<string, string>()
    let messageSetsCreated = 0

    for (const contentItem of parsed.contents) {
      const key = contentItem.name.trim().toLowerCase()
      let ms = messageSetByName.get(key)
      if (!ms) {
        ms = await prisma.messageSet.create({
          data: {
            name: contentItem.name,
            subject: contentItem.subject,
            message: contentItem.body,
            replyTo: contentItem.replyTo,
            status: 'active',
          },
          select: { id: true, name: true },
        })
        messageSetByName.set(key, ms)
        messageSetsCreated++
      }
      contentIdToMessageSetId.set(contentItem.contentId, ms.id)
    }

    // 6. Assign inboxes to sender group & sync defaultMessageSetId
    const inboxUpdates: Promise<unknown>[] = []
    for (const ix of parsed.inboxes) {
      const dbInbox = inboxByEmail.get(ix.email.trim().toLowerCase())!
      const targetMsgSetId = contentIdToMessageSetId.get(ix.contentId)!
      if (
        dbInbox.clientId !== matchedClient.id ||
        dbInbox.groupId !== group.id ||
        dbInbox.defaultMessageSetId !== targetMsgSetId
      ) {
        inboxUpdates.push(
          prisma.inbox.update({
            where: { id: dbInbox.id },
            data: {
              clientId: matchedClient.id,
              groupId: group.id,
              defaultMessageSetId: targetMsgSetId,
            },
          })
        )
      }
    }
    for (let i = 0; i < inboxUpdates.length; i += 25) {
      await Promise.all(inboxUpdates.slice(i, i + 25))
    }

    // 7. Create/update RecipientList records (with authorization attestation)
    const now = new Date()
    const listNames = parsed.recipientLists.map(l => l.name)
    const existingLists = await prisma.recipientList.findMany({
      where: { name: { in: listNames } },
      select: { id: true, name: true },
    })
    const listByName = new Map(existingLists.map(l => [l.name, l.id]))
    const setIdToListId = new Map<string, string>()

    for (const listDef of parsed.recipientLists) {
      const existingId = listByName.get(listDef.name)
      if (existingId) {
        await prisma.recipientList.update({
          where: { id: existingId },
          data: {
            authorizationConfirmed: true,
            authorizedClientName: authResult.clientName,
            authorizedBy: authResult.authorizedBy,
            authorizationTimestamp: now,
          },
        })
        setIdToListId.set(listDef.setId, existingId)
      } else {
        const createdList = await prisma.recipientList.create({
          data: {
            name: listDef.name,
            description: `Quick Launch set ${listDef.setId}`,
            authorizationConfirmed: true,
            authorizedClientName: authResult.clientName,
            authorizedBy: authResult.authorizedBy,
            authorizationTimestamp: now,
          },
          select: { id: true },
        })
        listByName.set(listDef.name, createdList.id)
        setIdToListId.set(listDef.setId, createdList.id)
      }
    }

    // 8. Batch-resolve & upsert Recipient records (findMany + createMany + chunked updates)
    const desiredByEmail = new Map<string, { email: string; name: string | null; recipientListId: string }>()
    for (const listDef of parsed.recipientLists) {
      const listId = setIdToListId.get(listDef.setId)!
      for (const rec of listDef.recipients) {
        const emailLower = rec.email.trim().toLowerCase()
        if (!desiredByEmail.has(emailLower)) {
          desiredByEmail.set(emailLower, {
            email: emailLower,
            name: rec.name,
            recipientListId: listId,
          })
        }
      }
    }

    const allEmails = Array.from(desiredByEmail.keys())
    const existingRecipients: Array<{
      id: string
      email: string
      name: string | null
      recipientListId: string | null
      status: string
    }> = []

    for (let i = 0; i < allEmails.length; i += 500) {
      const chunk = allEmails.slice(i, i + 500)
      const found = await prisma.recipient.findMany({
        where: { email: { in: chunk } },
        select: { id: true, email: true, name: true, recipientListId: true, status: true },
      })
      existingRecipients.push(...found)
    }

    const existingRecMap = new Map(existingRecipients.map(r => [r.email.toLowerCase(), r]))
    const toCreate: Array<{ email: string; name: string | null; recipientListId: string; status: string }> = []
    const toUpdate: Array<{ id: string; name: string | null; recipientListId: string; status: string }> = []

    for (const [emailLower, desired] of desiredByEmail.entries()) {
      const existing = existingRecMap.get(emailLower)
      if (!existing) {
        toCreate.push({
          email: desired.email,
          name: desired.name,
          recipientListId: desired.recipientListId,
          status: 'active',
        })
      } else {
        const nextName = desired.name !== null ? desired.name : existing.name
        if (
          existing.name !== nextName ||
          existing.recipientListId !== desired.recipientListId ||
          existing.status !== 'active'
        ) {
          toUpdate.push({
            id: existing.id,
            name: nextName,
            recipientListId: desired.recipientListId,
            status: 'active',
          })
        }
      }
    }

    for (let i = 0; i < toCreate.length; i += 500) {
      await prisma.recipient.createMany({
        data: toCreate.slice(i, i + 500),
        skipDuplicates: true,
      })
    }

    for (let i = 0; i < toUpdate.length; i += 25) {
      const chunk = toUpdate.slice(i, i + 25)
      await Promise.all(
        chunk.map(u =>
          prisma.recipient.update({
            where: { id: u.id },
            data: { name: u.name, recipientListId: u.recipientListId, status: u.status },
          })
        )
      )
    }

    const emailToRecipientId = new Map<string, string>()
    for (let i = 0; i < allEmails.length; i += 500) {
      const chunk = allEmails.slice(i, i + 500)
      const resolved = await prisma.recipient.findMany({
        where: { email: { in: chunk } },
        select: { id: true, email: true },
      })
      for (const r of resolved) {
        emailToRecipientId.set(r.email.toLowerCase(), r.id)
      }
    }

    // 9. Create SchedulePlan & chronological ScheduleSlots
    const plan = await prisma.schedulePlan.create({
      data: {
        name: campaign.planName,
        clientId: matchedClient.id,
        groupId: group.id,
        timezone: tz,
        status: 'Scheduled',
      },
    })

    const createdSlots: Array<{
      id: string
      scheduledDate: string
      startTime: string
      emailCount: number
      intervalMinutes: number
    }> = []

    for (let i = 0; i < parsed.slots.length; i++) {
      const slot = parsed.slots[i]
      const createdSlot = await prisma.scheduleSlot.create({
        data: {
          schedulePlanId: plan.id,
          slotNumber: i + 1,
          scheduledDate: slot.scheduledDate,
          startTime: slot.startTime,
          emailCount: slot.emailsPerInbox,
          intervalMinutes: slot.intervalMinutes,
          usePlanSenders: true,
          usePlanRecipients: true,
          status: 'Scheduled',
        },
        select: {
          id: true,
          scheduledDate: true,
          startTime: true,
          emailCount: true,
          intervalMinutes: true,
        },
      })
      createdSlots.push(createdSlot)
    }

    // 10. Generate per-inbox ScheduledEmail jobs chronologically across slots
    // Build per-inbox ordered unique recipient IDs from mapped recipient sets
    const recipientsBySetId = new Map(parsed.recipientLists.map(l => [l.setId, l.recipients]))
    const inboxQueues = parsed.inboxes.map(ix => {
      const dbInbox = inboxByEmail.get(ix.email.trim().toLowerCase())!
      const msgSetId = contentIdToMessageSetId.get(ix.contentId)!
      const seen = new Set<string>()
      const recipientIds: string[] = []
      for (const sid of ix.recipientSetIds) {
        const recs = recipientsBySetId.get(sid) || []
        for (const rec of recs) {
          const id = emailToRecipientId.get(rec.email.trim().toLowerCase())
          if (id && !seen.has(id)) {
            seen.add(id)
            recipientIds.push(id)
          }
        }
      }
      return {
        inboxId: dbInbox.id,
        messageSetId: msgSetId,
        recipientIds,
        cursor: 0,
      }
    })

    const recipientOccupiedMs = new Map<string, Set<number>>()
    const jobs: Array<{
      clientId: string
      groupId: string
      inboxId: string
      recipientId: string
      messageSetId: string
      scheduledAt: Date
      status: string
      schedulePlanId: string
      scheduleSlotId: string
    }> = []

    for (const slot of createdSlots) {
      const slotStartMs = localToUtc(slot.scheduledDate, slot.startTime, tz).getTime()
      const intervalMs = (slot.intervalMinutes || 0) * 60_000

      for (const queue of inboxQueues) {
        const remaining = queue.recipientIds.length - queue.cursor
        const take = Math.min(slot.emailCount, remaining)
        for (let j = 0; j < take; j++) {
          const recipientId = queue.recipientIds[queue.cursor + j]
          let candidateMs = slotStartMs + j * intervalMs

          let occupied = recipientOccupiedMs.get(recipientId)
          if (!occupied) {
            occupied = new Set<number>()
            recipientOccupiedMs.set(recipientId, occupied)
          }
          // Stagger by 1 minute only when multiple inboxes target the same recipient at the same timestamp
          while (occupied.has(candidateMs)) {
            candidateMs += 60_000
          }
          occupied.add(candidateMs)

          jobs.push({
            clientId: matchedClient.id,
            groupId: group.id,
            inboxId: queue.inboxId,
            recipientId,
            messageSetId: queue.messageSetId,
            scheduledAt: new Date(candidateMs),
            status: 'Scheduled',
            schedulePlanId: plan.id,
            scheduleSlotId: slot.id,
          })
        }
        queue.cursor += take
      }
    }

    for (let i = 0; i < jobs.length; i += 1000) {
      await prisma.scheduledEmail.createMany({
        data: jobs.slice(i, i + 1000),
      })
    }

    await prisma.activityLog.create({
      data: {
        message: `Quick Launch "${plan.name}" executed: ${createdSlots.length} slot(s), ${jobs.length} email(s) queued across ${inboxQueues.length} inbox(es)`,
        level: 'info',
        category: 'user_action',
      },
    })

    return NextResponse.json(
      {
        planId: plan.id,
        planName: plan.name,
        groupId: group.id,
        slotsCreated: createdSlots.length,
        created: jobs.length,
        messageSetsCreated,
        recipientListsProcessed: parsed.recipientLists.length,
      },
      { status: 201 }
    )
  } catch (e) {
    console.error('Quick Launch execute error:', e)
    return NextResponse.json({ error: String(e) }, { status: 500 })
  }
}
