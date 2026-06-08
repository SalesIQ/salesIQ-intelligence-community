/**
 * Unipile account lifecycle — keeps our DB and Unipile in sync so we never pay
 * for a seat that should no longer have access.
 *
 * Sources of truth:
 *   - DB `oAuthConnection` row with provider='linkedin_unipile' and is_active.
 *   - Unipile account on their side, billed monthly per active account.
 *
 * On Cloud, a workspace can keep its LinkedIn connection only while
 * `getWorkspaceAccess(workspaceId).productive` is true (active subscription,
 * card-less trial still valid, etc.). Elsewhere — self-hosted — this is a
 * no-op because the access check returns productive=true.
 */
import { prisma } from '@/lib/prisma'
import { getWorkspaceAccess } from '@/lib/billing/trial'
import { logError } from '@/lib/logger'

const UNIPILE_DSN = process.env.UNIPILE_DSN || ''
const UNIPILE_API_KEY = process.env.UNIPILE_API_KEY || ''

/**
 * Best-effort DELETE on Unipile for a single account_id, then mark the local
 * row inactive. Never throws — a Unipile-side error must not block the caller
 * (the sweeper will retry on the next pass).
 */
async function releaseUnipileAccount(connectionId: string, accountId: string): Promise<boolean> {
  if (UNIPILE_DSN && UNIPILE_API_KEY) {
    try {
      const res = await fetch(`https://${UNIPILE_DSN}/api/v1/accounts/${accountId}`, {
        method: 'DELETE',
        headers: { 'X-API-KEY': UNIPILE_API_KEY },
      })
      // 404 means it's already gone Unipile-side — treat as success.
      if (!res.ok && res.status !== 404) {
        logError('unipile-disconnect.api', new Error(`DELETE ${accountId} → ${res.status}`))
        return false
      }
    } catch (err) {
      logError('unipile-disconnect.fetch', err)
      return false
    }
  }

  await prisma.oAuthConnection.update({
    where: { id: connectionId },
    data: { is_active: false },
  })
  return true
}

/**
 * Disconnect every active `linkedin_unipile` connection a single user owns.
 * Use this on user deactivation.
 */
export async function disconnectUnipileForUser(userId: string): Promise<number> {
  const connections = await prisma.oAuthConnection.findMany({
    where: { user_id: userId, provider: 'linkedin_unipile', is_active: true },
    select: { id: true, account_id: true },
  })

  let released = 0
  for (const c of connections) {
    if (!c.account_id) continue
    if (await releaseUnipileAccount(c.id, c.account_id)) released++
  }
  return released
}

/**
 * Disconnect every active `linkedin_unipile` connection across all users in a
 * workspace. Use this on subscription cancellation or workspace deactivation.
 */
export async function disconnectUnipileForWorkspace(workspaceId: string): Promise<number> {
  const connections = await prisma.oAuthConnection.findMany({
    where: { workspace_id: workspaceId, provider: 'linkedin_unipile', is_active: true },
    select: { id: true, account_id: true },
  })

  let released = 0
  for (const c of connections) {
    if (!c.account_id) continue
    if (await releaseUnipileAccount(c.id, c.account_id)) released++
  }
  return released
}

/**
 * Pre-flight gate: can this workspace start (or keep) a LinkedIn connection?
 * Single source of truth for the connect button and the periodic sweeper.
 */
export async function canWorkspaceConnectUnipile(workspaceId: string): Promise<boolean> {
  const access = await getWorkspaceAccess(workspaceId)
  return access.productive
}
