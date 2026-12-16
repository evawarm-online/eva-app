import type { PrismaClient } from '@prisma/client'

export interface AttestationPayload {
  authorizationConfirmed?: unknown
  authorization_confirmed?: unknown
  authorizedClientName?: unknown
  authorized_client_name?: unknown
  authorizedBy?: unknown
  authorized_by?: unknown
}

export type AttestationValidationResult =
  | { ok: true; clientName: string; authorizedBy: string }
  | { ok: false; error: string }

/**
 * Validates client authorization attestation fields from a recipient-list upload request.
 */
export function validateAuthorizationAttestation(body: AttestationPayload): AttestationValidationResult {
  const confirmed = body.authorizationConfirmed ?? body.authorization_confirmed
  const rawClientName = body.authorizedClientName ?? body.authorized_client_name
  const rawAuthorizedBy = body.authorizedBy ?? body.authorized_by

  if (confirmed !== true) {
    return {
      ok: false,
      error: 'Authorization confirmation checkbox must be checked before uploading recipients.',
    }
  }

  const clientName = typeof rawClientName === 'string' ? rawClientName.trim() : ''
  const authorizedBy = typeof rawAuthorizedBy === 'string' ? rawAuthorizedBy.trim() : ''

  if (!clientName) {
    return { ok: false, error: 'Client organization name is required.' }
  }
  if (!authorizedBy) {
    return { ok: false, error: 'Authorized by (name) is required.' }
  }
  if (clientName.length > 255 || authorizedBy.length > 255) {
    return { ok: false, error: 'Client organization and authorizer name must be 255 characters or fewer.' }
  }

  return { ok: true, clientName, authorizedBy }
}

/**
 * Returns names of any recipient lists in `listIds` lacking authorization attestation.
 */
export async function findUnauthorizedListNames(
  prisma: PrismaClient,
  listIds: string[]
): Promise<string[]> {
  if (!listIds.length) return []
  const unauthorized = await prisma.recipientList.findMany({
    where: { id: { in: listIds }, authorizationConfirmed: false },
    select: { name: true },
  })
  return unauthorized.map(l => l.name)
}

/**
 * Returns deduplicated list names for any recipients belonging to an unauthorized list.
 */
export async function findUnauthorizedListNamesForRecipients(
  prisma: PrismaClient,
  recipientIds: string[]
): Promise<string[]> {
  if (!recipientIds.length) return []
  const blockedRecipients = await prisma.recipient.findMany({
    where: {
      id: { in: recipientIds },
      recipientList: { is: { authorizationConfirmed: false } },
    },
    select: { recipientList: { select: { name: true } } },
  })
  return [...new Set(
    blockedRecipients
      .map(r => r.recipientList?.name)
      .filter((name): name is string => Boolean(name))
  )]
}

/**
 * Formats a clear user-facing error message for unauthorized recipient lists.
 */
export function formatUnauthorizedListsError(listNames: string[], action: 'schedule' | 'send'): string {
  const quoted = listNames.map(n => `"${n}"`).join(', ')
  return `Cannot ${action}: recipient list${listNames.length > 1 ? 's' : ''} ${quoted} ${listNames.length > 1 ? 'do' : 'does'} not have authorization attestation confirmed.`
}
