import type { PrismaClient } from '@prisma/client'

export interface SanitizedInboxSource {
  id: string
  email: string
  clientId: string
  groupId: string | null
  teamMemberId: string | null
  defaultMessageSetId: string | null
  provider: string
  connectionStatus: string
  oauthTokenJson?: string | null
  connectedAt?: Date | null
  lastChecked: Date | null
  status: string
  isDemo: boolean
  signature: string | null
  createdAt: Date
  updatedAt: Date
  [key: string]: unknown
}

/**
 * Strips raw OAuth token JSON from an inbox record and exposes `hasOauthToken`.
 */
export function sanitizeInbox<T extends SanitizedInboxSource>(inbox: T) {
  const { oauthTokenJson, ...rest } = inbox
  return {
    ...rest,
    hasOauthToken: Boolean(oauthTokenJson),
  }
}

export interface InlineContentInput {
  contentMode?: string
  defaultMessageSetId?: string | null
  contentSubject?: string
  contentReplyTo?: string | null
  contentMessage?: string
}

/**
 * Resolves the `defaultMessageSetId` for an inbox create/update.
 * When `contentMode === 'write'` and subject/message are provided, creates or updates
 * a dedicated `<email> — Content` MessageSet.
 */
export async function resolveInboxMessageSetId(
  prisma: PrismaClient,
  email: string,
  existingDefaultMessageSetId: string | null | undefined,
  input: InlineContentInput
): Promise<string | null> {
  if (input.contentMode === 'write') {
    const subject = (input.contentSubject || '').trim()
    const message = (input.contentMessage || '').trim()
    const replyTo = (input.contentReplyTo || '').trim() || null
    if (!subject && !message) {
      return null
    }
    if (!subject || !message) {
      throw new Error('Both Subject and Message Body are required when writing inbox content.')
    }

    const expectedName = `${email} — Content`
    if (existingDefaultMessageSetId) {
      const existing = await prisma.messageSet.findUnique({ where: { id: existingDefaultMessageSetId } })
      if (existing && existing.name === expectedName) {
        const updated = await prisma.messageSet.update({
          where: { id: existing.id },
          data: { subject, message, replyTo },
        })
        return updated.id
      }
    }

    const created = await prisma.messageSet.create({
      data: {
        name: expectedName,
        subject,
        message,
        replyTo,
        status: 'active',
      },
    })
    return created.id
  }

  if (input.contentMode === 'library' || input.defaultMessageSetId !== undefined) {
    return input.defaultMessageSetId || null
  }

  return existingDefaultMessageSetId ?? null
}
