/**
 * Onboarding gate — a user must connect an email account AND a LinkedIn
 * account before the app is usable. Until both are connected, every app page
 * is redirected to /settings/connections (enforced in the root layout).
 */
import { prisma } from '@/lib/prisma'

/** Providers (oauth_connections.provider) that satisfy the "email" requirement. */
const EMAIL_PROVIDERS = ['microsoft', 'google', 'outlook_unipile']
/** Provider that satisfies the "LinkedIn" requirement. */
const LINKEDIN_PROVIDER = 'linkedin_unipile'

export interface ConnectionStatus {
  hasEmail: boolean
  hasLinkedIn: boolean
  /** Both an email account and LinkedIn are connected. */
  complete: boolean
}

/** Which required connections a user currently has (active connections only). */
export async function getConnectionStatus(userId: string): Promise<ConnectionStatus> {
  const rows = await prisma.oAuthConnection.findMany({
    where: { user_id: userId, is_active: true },
    select: { provider: true },
  })
  const providers = new Set(rows.map((r) => r.provider))
  const hasEmail = EMAIL_PROVIDERS.some((p) => providers.has(p))
  const hasLinkedIn = providers.has(LINKEDIN_PROVIDER)
  return { hasEmail, hasLinkedIn, complete: hasEmail && hasLinkedIn }
}

/** Routes reachable without completed onboarding (auth, legal, all settings). */
const ONBOARDING_EXEMPT = ['/login', '/signup', '/privacy', '/terms', '/dpa', '/settings']

/**
 * True when a page should be blocked until onboarding is complete. Auth/legal
 * pages and the whole /settings area (so the user can reach /settings/connections
 * and /settings/billing) are always reachable.
 */
export function pathRequiresOnboarding(pathname: string): boolean {
  if (!pathname) return false
  return !ONBOARDING_EXEMPT.some((p) => pathname === p || pathname.startsWith(p + '/'))
}
