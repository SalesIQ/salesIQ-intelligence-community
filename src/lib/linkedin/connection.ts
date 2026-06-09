/**
 * LinkedIn connection-status cache for the contact card actions.
 *
 * Caches the relationship between the sender's LinkedIn account and a contact
 * so that opening a contact card doesn't trigger a Unipile profile fetch every
 * time. Refreshed lazily: any reader checks `isStale()` and re-fetches when
 * needed; the find-linkedin endpoint warms the cache when an URL is first
 * discovered; the send-invite endpoint marks the status `pending` immediately.
 *
 * GDPR: the snapshot lives on `Contact` and is deleted on cascade with it.
 * TTL keeps storage minimal.
 */
import { prisma } from '@/lib/prisma'
import { checkConnectionAccepted } from '@/lib/unipile'
import { logError } from '@/lib/logger'

export const STATUS_TTL_DAYS = 7

export type ConnectionStatus = 'connected' | 'pending' | 'not_connected'

export function isStale(checkedAt: Date | null | undefined): boolean {
  if (!checkedAt) return true
  const ageMs = Date.now() - checkedAt.getTime()
  return ageMs > STATUS_TTL_DAYS * 24 * 60 * 60 * 1000
}

/**
 * Hit Unipile to read the current relationship and persist it on the contact
 * row. Returns the resolved status, or `null` if the contact has no LinkedIn
 * URL or Unipile isn't configured (no-op in self-hosted setups without keys).
 */
export async function refreshConnectionStatus(
  contactId: string,
  userId?: string,
): Promise<ConnectionStatus | null> {
  const contact = await prisma.contact.findUnique({
    where: { id: contactId },
    select: { id: true, linkedin_url: true, linkedin_connection_status: true },
  })
  if (!contact?.linkedin_url) return null

  let status: ConnectionStatus
  try {
    const connected = await checkConnectionAccepted(contact.linkedin_url, userId)
    if (connected) {
      status = 'connected'
    } else if (contact.linkedin_connection_status === 'pending') {
      // Don't downgrade `pending` to `not_connected` on a manual refresh — the
      // invite is still in flight on LinkedIn's side until either accepted
      // (becomes `connected`) or withdrawn. Resetting here would let the user
      // re-send an invite and trigger LinkedIn's `already_invited_recently`
      // rate limit.
      status = 'pending'
    } else {
      status = 'not_connected'
    }
  } catch (err) {
    logError('linkedin.refreshConnectionStatus', err)
    return null
  }

  await prisma.contact.update({
    where: { id: contactId },
    data: {
      linkedin_connection_status: status,
      linkedin_connection_checked_at: new Date(),
    },
  })
  return status
}

/**
 * Cache-first connection check used by the cadence dispatcher. Avoids
 * hitting Unipile every send-window when the workspace already has a fresh
 * `connected` snapshot on the contact (set either by the new_relation
 * webhook or by a recent manual refresh).
 *
 * Cache rules:
 *   - status='connected' AND not stale (within TTL) → trust the cache, return true
 *   - any other status (pending / not_connected / null / stale) → refresh from
 *     Unipile, persist the new value, return the resolved boolean
 *
 * The "trust connected" path can theoretically miss a contact who removed the
 * connection right after the last check — acceptable trade-off vs the
 * per-send Unipile profile fetch + LinkedIn `profile_view` quota cost.
 */
export async function isContactConnected(
  contact: {
    id: string
    linkedin_url: string | null
    linkedin_connection_status: string | null
    linkedin_connection_checked_at: Date | null
  },
  userId?: string,
): Promise<boolean> {
  if (!contact.linkedin_url) return false
  if (
    contact.linkedin_connection_status === 'connected' &&
    !isStale(contact.linkedin_connection_checked_at)
  ) {
    return true
  }
  const refreshed = await refreshConnectionStatus(contact.id, userId)
  return refreshed === 'connected'
}

/**
 * Mark the contact as `pending` after a successful invite send — avoids a
 * roundtrip to Unipile to confirm something we already know.
 */
export async function markPending(contactId: string): Promise<void> {
  await prisma.contact.update({
    where: { id: contactId },
    data: {
      linkedin_connection_status: 'pending',
      linkedin_connection_checked_at: new Date(),
    },
  })
}
