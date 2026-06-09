/**
 * Unipile API — LinkedIn & Email integration
 * Search, send messages, track replies.
 */

import { prisma } from '@/lib/prisma'
import { decrypt } from '@/lib/encryption'
import { requireUser } from '@/lib/auth'
import { recordLinkedInActionForUser } from '@/lib/linkedin/budget'

const UNIPILE_DSN = process.env.UNIPILE_DSN || ''
const UNIPILE_API_KEY = process.env.UNIPILE_API_KEY || ''

// ─── Daily limits (anti-ban) ───────────────────────────────────────────────
// Fixed max caps (used by launch route for overflow batching)
export const DAILY_LIMITS = {
  linkedin_invite: 20,
  linkedin_message: 50,
  email: 100,
} as const

/**
 * Generate randomized daily limits for anti-ban.
 * Called once per cron run — limits vary each day.
 */
export function getRandomDailyLimits() {
  return {
    linkedin_invite: 15 + Math.floor(Math.random() * 6), // 15–20
    linkedin_message: 20 + Math.floor(Math.random() * 6), // 20–25
    email: 100,
  }
}

/**
 * Max LinkedIn actions (invites + messages combined) per rolling hour, per
 * account. Anti-burst: even within the daily cap, a human doesn't fire 20
 * invites in 20 minutes.
 */
export const HOURLY_LINKEDIN_CAP = 8

/**
 * Result of a LinkedIn send. `restricted` means Unipile/LinkedIn signalled a
 * rate-limit or account restriction — the caller should trip the circuit
 * breaker rather than treat it as an ordinary failure.
 */
export type LinkedInSendResult =
  | { messageId: string; chatId: string }
  | { restricted: true; reason: string }
  | null

/**
 * Inspect a failed Unipile response for signs of a LinkedIn restriction.
 * Returns a human-readable reason string, or null for an ordinary error.
 */
function detectRestriction(status: number, body: string): string | null {
  if (status === 429) return 'HTTP 429 — rate limited by LinkedIn'
  if (status === 403) return 'HTTP 403 — forbidden, possible account restriction'
  if (
    /restrict|limit reached|too many|flagged|blocked|account.*review|unusual activity/i.test(body)
  ) {
    return body.slice(0, 200)
  }
  return null
}

/**
 * If a Unipile response signals a LinkedIn restriction, trip the
 * `oauth_connections.cooldown_until` circuit breaker (2h → 6h → 24h
 * escalation, same scheme as the cadence pipeline). Idempotent and silent:
 * never throws, never blocks the calling code path. Pass the response
 * already-consumed-as-text to avoid a double-read.
 */
async function tripCooldownIfRestricted(
  userId: string | null | undefined,
  status: number,
  body: string,
  source: string,
): Promise<void> {
  if (!userId) return
  const reason = detectRestriction(status, body)
  if (!reason) return
  try {
    const conn = await prisma.oAuthConnection.findFirst({
      where: { user_id: userId, provider: 'linkedin_unipile' },
      select: { id: true, consecutive_failures: true },
    })
    if (!conn) return
    const failures = conn.consecutive_failures + 1
    const hours = failures >= 3 ? 24 : failures === 2 ? 6 : 2
    await prisma.oAuthConnection.update({
      where: { id: conn.id },
      data: {
        cooldown_until: new Date(Date.now() + hours * 60 * 60 * 1000),
        consecutive_failures: failures,
        restriction_reason: reason.slice(0, 300),
      },
    })
    console.warn(
      `[Unipile:${source}] LinkedIn restriction detected — cooldown for ${hours}h (failure #${failures}): ${reason}`,
    )
  } catch {
    /* never break the caller */
  }
}

/**
 * Resolve the effective user id for the current call: explicit param wins,
 * else fall back to the request-bound auth context. Returns null on failure
 * — instrumentation downstream is best-effort and tolerates a missing id.
 */
async function resolveUserId(userId?: string): Promise<string | null> {
  if (userId) return userId
  try {
    return (await requireUser()).userId
  } catch {
    return null
  }
}

/**
 * Get the LinkedIn account_id for a workspace.
 * Reads from OAuthConnection (user's connected LinkedIn account).
 * Returns null if no LinkedIn is connected.
 */
export async function getLinkedInAccountIdExported(userId?: string): Promise<string | null> {
  return getLinkedInAccountId(userId)
}

async function getLinkedInAccountId(userId?: string): Promise<string | null> {
  try {
    const uid = userId || (await requireUser()).userId
    const connection = await prisma.oAuthConnection.findFirst({
      where: {
        user_id: uid,
        provider: 'linkedin_unipile',
        is_active: true,
      },
      select: { account_id: true, access_token: true },
    })

    if (connection?.account_id) return connection.account_id

    // Fallback: try to decrypt the access_token (which stores account_id encrypted)
    if (connection?.access_token) {
      try {
        return decrypt(connection.access_token)
      } catch {
        /* ignore */
      }
    }

    return null
  } catch {
    return null
  }
}

/**
 * True if this user's LinkedIn account is in a restriction cooldown — the
 * cadence circuit breaker tripped recently. Search functions skip while
 * cooled down: profile views and searches also count toward LinkedIn's
 * behavioral envelope, so hammering a flagged account only makes it worse.
 */
async function isLinkedInAccountCooledDown(userId?: string): Promise<boolean> {
  try {
    const uid = userId || (await requireUser()).userId
    const conn = await prisma.oAuthConnection.findFirst({
      where: { user_id: uid, provider: 'linkedin_unipile' },
      select: { cooldown_until: true },
    })
    return conn?.cooldown_until != null && conn.cooldown_until > new Date()
  } catch {
    return false
  }
}

/**
 * Check if LinkedIn is connected for a workspace.
 */
export async function isLinkedInConnected(userId?: string): Promise<boolean> {
  const accountId = await getLinkedInAccountId(userId)
  return !!accountId
}

/**
 * Check if the user has Sales Navigator access.
 */
export async function hasSalesNavigator(userId?: string): Promise<boolean> {
  try {
    const uid = userId || (await requireUser()).userId
    const connection = await prisma.oAuthConnection.findFirst({
      where: { user_id: uid, provider: 'linkedin_unipile', is_active: true },
      select: { premium_features: true },
    })
    return connection?.premium_features?.includes('sales_navigator') ?? false
  } catch {
    return false
  }
}

interface UnipileSearchResult {
  public_profile_url?: string
  public_identifier?: string
  name?: string
  first_name?: string
  last_name?: string
  headline?: string
  location?: string
}

interface UnipileSearchResponse {
  items?: UnipileSearchResult[]
}

export interface LinkedInProfileResult {
  url: string | null
  headline: string | null
  role: string | null
  companyId: string | null
  companyUrl: string | null
}

export async function searchLinkedInProfile(
  fullName: string,
  companyName: string,
  userId?: string,
): Promise<LinkedInProfileResult> {
  const empty: LinkedInProfileResult = {
    url: null,
    headline: null,
    role: null,
    companyId: null,
    companyUrl: null,
  }
  const accountId = await getLinkedInAccountId(userId)
  if (!UNIPILE_DSN || !UNIPILE_API_KEY || !accountId) {
    console.warn('[Unipile] Missing config — skipping LinkedIn search')
    return empty
  }
  if (await isLinkedInAccountCooledDown(userId)) {
    console.warn('[Unipile] LinkedIn account in cooldown — skipping profile search')
    return empty
  }

  const uid = await resolveUserId(userId)
  await recordLinkedInActionForUser(uid, 'search', 'searchLinkedInProfile')

  try {
    const url = `https://${UNIPILE_DSN}/api/v1/linkedin/search?account_id=${accountId}`

    console.log(`[Unipile] Searching: "${fullName}" @ "${companyName}"`)

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'X-API-KEY': UNIPILE_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        api: 'classic',
        category: 'people',
        keywords: `${fullName} ${companyName}`,
      }),
    })

    if (!res.ok) {
      const errBody = await res.text()
      console.error(`[Unipile] HTTP ${res.status}: ${errBody}`)
      await tripCooldownIfRestricted(uid, res.status, errBody, 'searchLinkedInProfile')
      return empty
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json()
    const items = data.items || []

    if (items.length === 0) {
      console.log(`[Unipile] No results for "${fullName}" @ "${companyName}"`)
      return empty
    }

    const best = items[0]
    const profileUrl =
      best.public_profile_url ||
      (best.public_identifier ? `https://www.linkedin.com/in/${best.public_identifier}` : null)

    console.log(
      `[Unipile] Found: ${profileUrl} for "${fullName}" — role: "${best.role || ''}" — company_id: ${best.company_id || 'none'}`,
    )
    return {
      url: profileUrl || null,
      headline: best.headline || null,
      role: best.role || null,
      companyId: best.company_id || null,
      companyUrl: best.company_url || null,
    }
  } catch (error) {
    console.error('[Unipile] Error:', error instanceof Error ? error.message : error)
    return empty
  }
}

/**
 * Search decision makers at a company via LinkedIn people search.
 * Returns people whose headline mentions the company name.
 */
export interface UnipilePersonResult {
  name: string
  firstName: string | null
  lastName: string | null
  headline: string | null
  role: string | null
  linkedinUrl: string | null
  location: string | null
  companyId: string | null
  companyUrl: string | null
}

export interface LinkedInPeopleSearchResult {
  people: UnipilePersonResult[]
  cursor: string | null
}

/**
 * Search LinkedIn people at a company.
 * Supports 3 modes: decision_makers, all_employees, specific_title.
 * Supports pagination via cursor.
 */
export async function searchLinkedInPeople(
  companyName: string,
  options: {
    mode: 'decision_makers' | 'all_employees' | 'specific_title'
    specificTitle?: string
    maxResults?: number
    linkedinCompanyId?: string | null
    userId?: string
    cursor?: string
  },
): Promise<LinkedInPeopleSearchResult> {
  const { mode, specificTitle, linkedinCompanyId, userId, cursor } = options
  const maxResults = options.maxResults || (mode === 'all_employees' ? 20 : 5)

  const accountId = await getLinkedInAccountId(userId)
  if (!UNIPILE_DSN || !UNIPILE_API_KEY || !accountId) {
    console.warn('[Unipile] Missing config — skipping people search')
    return { people: [], cursor: null }
  }
  if (await isLinkedInAccountCooledDown(userId)) {
    console.warn('[Unipile] LinkedIn account in cooldown — skipping people search')
    return { people: [], cursor: null }
  }

  const uid = await resolveUserId(userId)
  await recordLinkedInActionForUser(uid, 'search', 'searchLinkedInPeople')

  const url = `https://${UNIPILE_DSN}/api/v1/linkedin/search?account_id=${accountId}`

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function toResult(p: any): UnipilePersonResult {
    const profileUrl =
      p.public_profile_url ||
      (p.public_identifier ? `https://www.linkedin.com/in/${p.public_identifier}` : null)
    const cleanUrl = profileUrl ? profileUrl.split('?')[0] : null
    const nameParts = (p.name || '').trim().split(' ')
    return {
      name: p.name || '',
      firstName: nameParts[0] || null,
      lastName: nameParts.slice(1).join(' ') || null,
      headline: p.headline || null,
      role: p.role || null,
      linkedinUrl: cleanUrl,
      location: p.location || null,
      companyId: p.company_id || null,
      companyUrl: p.company_url || null,
    }
  }

  // Build keywords based on mode
  let keywords: string
  if (mode === 'decision_makers') {
    keywords = linkedinCompanyId
      ? 'CEO CTO founder directeur VP head'
      : `CEO founder ${companyName}`
  } else if (mode === 'specific_title') {
    keywords = linkedinCompanyId ? specificTitle || '' : `${specificTitle || ''} ${companyName}`
  } else {
    // all_employees — no title filter
    keywords = linkedinCompanyId ? '' : companyName
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const body: Record<string, any> = {
      api: 'classic',
      category: 'people',
    }
    if (keywords) body.keywords = keywords
    if (linkedinCompanyId) body.company = [linkedinCompanyId]
    if (cursor) body.cursor = cursor

    console.log(
      `[Unipile] People search — mode: ${mode}, keywords: "${keywords}", company_id: ${linkedinCompanyId || 'none'}${cursor ? ', cursor: ' + cursor : ''}`,
    )

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'X-API-KEY': UNIPILE_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    })

    if (!res.ok) {
      const errBody = await res.text()
      console.error(`[Unipile] People search HTTP ${res.status}: ${errBody}`)
      await tripCooldownIfRestricted(uid, res.status, errBody, 'searchLinkedInPeople')
      return { people: [], cursor: null }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json()
    const items = data.items || []
    const nextCursor = data.cursor || null

    console.log(`[Unipile] People search — ${items.length} results`)

    // If no company_id, filter by company name in headline (fallback)
    let filtered = items
    if (!linkedinCompanyId) {
      const companyLower = companyName.toLowerCase()
      const ignoreWords = new Set([
        'sa',
        'sas',
        'sarl',
        'sàrl',
        'ag',
        'gmbh',
        'ltd',
        'inc',
        'llc',
        'et',
        'and',
        'the',
        'le',
        'la',
        'les',
        'de',
        'du',
        'des',
        'en',
      ])
      const companyWords = companyLower
        .split(/[\s,.&-]+/)
        .filter((w: string) => w.length > 2 && !ignoreWords.has(w))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      filtered = items.filter((p: any) => {
        const headline = (p.headline || '').toLowerCase()
        return companyWords.some((w: string) => headline.includes(w))
      })
    }

    const seen = new Set<string>()
    const results: UnipilePersonResult[] = []
    for (const item of filtered) {
      const nameKey = (item.name || '').toLowerCase().trim()
      if (!nameKey || seen.has(nameKey)) continue
      seen.add(nameKey)
      results.push(toResult(item))
    }

    return {
      people: results.slice(0, maxResults),
      cursor: mode === 'all_employees' ? nextCursor : null,
    }
  } catch (error) {
    console.error('[Unipile] People search error:', error instanceof Error ? error.message : error)
    return { people: [], cursor: null }
  }
}

/**
 * Extract job title from LinkedIn headline.
 * e.g. "CEO at Light Frame" → "CEO"
 */
export function extractJobTitle(headline: string | null, companyName: string): string {
  if (!headline) return ''
  // Common patterns: "Title at Company", "Title | Company", "Title - Company", "Title, Company"
  const patterns = [' at ', ' chez ', ' @ ', ' | ', ' - ', ' – ', ', ']
  const lower = headline.toLowerCase()
  const companyLower = companyName.toLowerCase()

  for (const sep of patterns) {
    const idx = lower.indexOf(sep)
    if (idx > 0 && lower.slice(idx).includes(companyLower)) {
      return headline.slice(0, idx).trim()
    }
  }
  // Fallback: return headline as-is if it's short enough
  return headline.length <= 60 ? headline : ''
}

/**
 * Search LinkedIn jobs by keyword.
 * Returns raw job results for the pipeline.
 */
export interface UnipileJobResult {
  id: string
  title: string
  location: string
  posted_at: string | null
  url: string
  company_name: string
  company_url: string | null
  company_id: string | null
}

export async function searchLinkedInJobs(
  keyword: string,
  maxResults: number = 10,
  userId?: string,
  options?: { locationIds?: string[]; industryIds?: string[] },
): Promise<UnipileJobResult[]> {
  const accountId = await getLinkedInAccountId(userId)
  if (!UNIPILE_DSN || !UNIPILE_API_KEY || !accountId) {
    console.warn('[Unipile] Missing config — skipping jobs search')
    return []
  }

  const uid = await resolveUserId(userId)
  await recordLinkedInActionForUser(uid, 'search', 'searchLinkedInJobs')

  try {
    const url = `https://${UNIPILE_DSN}/api/v1/linkedin/search?account_id=${accountId}`

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const body: Record<string, any> = {
      api: 'classic',
      category: 'jobs',
      keywords: keyword,
    }
    if (options?.locationIds?.length) body.region = options.locationIds[0]
    if (options?.industryIds?.length) body.industry = options.industryIds

    console.log(
      `[Unipile] Jobs search: "${keyword}"${options?.locationIds ? ` region:${options.locationIds[0]}` : ''}${options?.industryIds ? ` industry:${options.industryIds}` : ''}`,
    )

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'X-API-KEY': UNIPILE_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    })

    if (!res.ok) {
      const errBody = await res.text()
      console.error(`[Unipile] Jobs HTTP ${res.status}: ${errBody}`)
      await tripCooldownIfRestricted(uid, res.status, errBody, 'searchLinkedInJobs')
      return []
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json()
    const items = (data.items || []).slice(0, maxResults)

    console.log(`[Unipile] Jobs found: ${items.length} for "${keyword}"`)

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return items.map((item: any) => {
      const companyId = item.company?.id ? String(item.company.id) : null
      const companyUrl =
        item.company?.profile_url ||
        (companyId ? `https://www.linkedin.com/company/${companyId}` : null)
      return {
        id: item.id || '',
        title: item.title || '',
        location: item.location || '',
        posted_at: item.posted_at || null,
        url: item.url || '',
        company_name: item.company?.name || '',
        company_url: companyUrl,
        company_id: companyId,
      }
    })
  } catch (error) {
    console.error('[Unipile] Jobs error:', error instanceof Error ? error.message : error)
    return []
  }
}

/**
 * Search LinkedIn company page URL + ID by company name.
 * Scores results against lead data (country) to pick the best match.
 */
export async function searchLinkedInCompany(
  companyName: string,
  options?: { country?: string; userId?: string },
): Promise<{ url: string | null; companyId: string | null }> {
  const accountId = await getLinkedInAccountId(options?.userId)
  if (!UNIPILE_DSN || !UNIPILE_API_KEY || !accountId) {
    return { url: null, companyId: null }
  }

  const uid = await resolveUserId(options?.userId)
  await recordLinkedInActionForUser(uid, 'company_view', 'searchLinkedInCompany')

  try {
    const url = `https://${UNIPILE_DSN}/api/v1/linkedin/search?account_id=${accountId}`

    // Clean company name: remove legal suffixes (SA, SARL, AG, GmbH, etc.)
    const legalSuffixes = new Set([
      'sa',
      'sas',
      'sarl',
      'sàrl',
      'ag',
      'gmbh',
      'ltd',
      'inc',
      'llc',
      'plc',
      'co',
      'corp',
      'se',
      'nv',
      'bv',
      'oy',
      'ab',
      'as',
      'aps',
      'sprl',
      'bvba',
      'srl',
      'spa',
      'snc',
    ])
    const cleanedName = companyName
      .split(/[\s,.&-]+/)
      .filter((w) => !legalSuffixes.has(w.toLowerCase()))
      .join(' ')
      .trim()

    console.log(`[Unipile] Company search: "${companyName}" → cleaned: "${cleanedName}"`)

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'X-API-KEY': UNIPILE_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        api: 'classic',
        category: 'companies',
        keywords: cleanedName || companyName,
      }),
    })

    if (!res.ok) {
      const errBody = await res.text()
      await tripCooldownIfRestricted(uid, res.status, errBody, 'searchLinkedInCompany')
      return { url: null, companyId: null }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json()
    const items = data.items || []

    if (items.length === 0) return { url: null, companyId: null }

    // Score each result to find the best match
    const companyLower = companyName.toLowerCase()
    const leadCountry = (options?.country || '').toLowerCase()

    // Country normalization map
    const countryMap: Record<string, string[]> = {
      france: ['france', 'fr', 'paris', 'lyon', 'marseille'],
      suisse: [
        'suisse',
        'switzerland',
        'schweiz',
        'ch',
        'zürich',
        'zurich',
        'genève',
        'geneva',
        'lausanne',
        'bern',
      ],
      allemagne: ['allemagne', 'germany', 'deutschland', 'de', 'berlin', 'münchen', 'munich'],
      belgique: ['belgique', 'belgium', 'be', 'bruxelles', 'brussels'],
      luxembourg: ['luxembourg', 'lu'],
    }

    function normalizeCountry(text: string): string {
      const lower = text.toLowerCase()
      for (const [key, variants] of Object.entries(countryMap)) {
        if (variants.some((v) => lower.includes(v))) return key
      }
      return lower
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const scored = items.map((item: any, index: number) => {
      let score = 0
      const itemName = (item.name || '').toLowerCase()
      const itemLocation = (item.location || '').toLowerCase()

      // Name matching
      if (itemName === companyLower)
        score += 4 // Exact match
      else if (itemName.includes(companyLower) || companyLower.includes(itemName)) score += 2 // Partial match

      // Country matching
      if (leadCountry && itemLocation) {
        const normalizedLead = normalizeCountry(leadCountry)
        const normalizedItem = normalizeCountry(itemLocation)
        if (normalizedLead && normalizedItem && normalizedLead === normalizedItem) score += 3
      }

      return { item, score, index }
    })

    // Sort by score desc, then by original order (index) for ties
    scored.sort((a: { score: number; index: number }, b: { score: number; index: number }) => {
      if (b.score !== a.score) return b.score - a.score
      return a.index - b.index
    })

    const best = scored[0].item
    console.log(
      `[Unipile] Company search: ${items.length} results, best: "${best.name}" (score: ${scored[0].score}/${scored.length > 1 ? `vs ${scored[1].score}` : '-'})`,
    )

    const companyUrl = best.profile_url || best.public_profile_url || best.url || null
    const companyId = best.id ? String(best.id) : null
    return { url: companyUrl, companyId }
  } catch {
    return { url: null, companyId: null }
  }
}

/**
 * Get full company profile from LinkedIn via Unipile.
 * Uses the company's LinkedIn public identifier (e.g. "sales-iq" from linkedin.com/company/sales-iq).
 * Returns website/domain and phone if available.
 */
export async function getLinkedInCompanyProfile(
  linkedinCompanyUrlOrId: string,
  userId?: string,
): Promise<{
  id: string | null
  profileUrl: string | null
  website: string | null
  phone: string | null
  description: string | null
  employeeCount: number | null
  industry: string | null
} | null> {
  const accountId = await getLinkedInAccountId(userId)
  if (!UNIPILE_DSN || !UNIPILE_API_KEY || !accountId) return null

  const uid = await resolveUserId(userId)
  await recordLinkedInActionForUser(uid, 'company_view', 'getLinkedInCompanyProfile')

  try {
    // Extract identifier: slug from URL, or use raw value (could be numeric ID)
    let identifier = linkedinCompanyUrlOrId
    const match = linkedinCompanyUrlOrId.match(/linkedin\.com\/company\/([^/?]+)/)
    if (match) identifier = match[1]

    const url = `https://${UNIPILE_DSN}/api/v1/linkedin/company/${encodeURIComponent(identifier)}?account_id=${accountId}`
    console.log(`[Unipile] Fetching company profile: ${identifier}`)

    const res = await fetch(url, {
      headers: {
        'X-API-KEY': UNIPILE_API_KEY,
        Accept: 'application/json',
      },
    })

    if (!res.ok) {
      const errBody = await res.text()
      console.error(`[Unipile] Company profile error: ${res.status} for identifier: ${identifier}`)
      await tripCooldownIfRestricted(uid, res.status, errBody, 'getLinkedInCompanyProfile')
      return null
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json()
    console.log(
      `[Unipile] Company profile for ${identifier}: website=${data.website || 'null'}, employee_count=${data.employee_count || 'null'}, industry=${data.industry || 'null'}`,
    )

    return {
      id: data.id || data.entity_urn || null,
      profileUrl: data.profile_url || null,
      website: data.website || null,
      phone: data.phone || null,
      description: data.description || null,
      employeeCount: data.employee_count || data.staff_count || null,
      industry: Array.isArray(data.industry) ? data.industry[0] : data.industry || null,
    }
  } catch (e) {
    console.error(`[Unipile] Company profile fetch failed:`, e)
    return null
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// SENDING — LinkedIn via Unipile
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Send a LinkedIn invitation via Unipile (without message by default).
 * @param linkedinUrl — the contact's LinkedIn profile URL
 * @returns { messageId, chatId } or null
 */
/**
 * Resolve a LinkedIn public identifier (the `/in/<slug>` part of the URL)
 * into the provider-specific internal ID (LinkedIn URN) that Unipile's
 * `/users/invite` endpoint requires. Returns `null` on lookup failure.
 *
 * LinkedIn's `/users/invite` rejects the public slug with
 * `errors/invalid_parameters: User ID does not match provider's expected
 * format`, so the slug has to be exchanged for the URN first via a profile
 * GET. The GET endpoint accepts either form.
 */
async function resolveLinkedInProviderId(
  identifier: string,
  accountId: string,
): Promise<string | null> {
  if (!UNIPILE_DSN || !UNIPILE_API_KEY) return null

  // Always do the GET lookup. Earlier we tried to short-circuit when the slug
  // looked like an URN already, but the heuristic mis-classified slugs with
  // non-ASCII characters (e.g. accented French names) and we ended up sending
  // a URL-encoded slug to /users/invite — which Unipile rejects.

  try {
    const res = await fetch(
      `https://${UNIPILE_DSN}/api/v1/users/${encodeURIComponent(identifier)}?account_id=${accountId}`,
      { headers: { 'X-API-KEY': UNIPILE_API_KEY } },
    )
    if (!res.ok) {
      console.error(`[Unipile] Resolve provider_id failed ${res.status}: ${await res.text()}`)
      return null
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json()
    const providerId = data.provider_id || null
    if (!providerId) {
      console.error('[Unipile] Profile fetch returned no provider_id, fields:', Object.keys(data))
    }
    return providerId
  } catch (err) {
    console.error('[Unipile] Resolve provider_id error:', err instanceof Error ? err.message : err)
    return null
  }
}

export async function sendLinkedInInvite(
  linkedinUrl: string,
  userId?: string,
): Promise<LinkedInSendResult> {
  const accountId = await getLinkedInAccountId(userId)
  if (!UNIPILE_DSN || !UNIPILE_API_KEY || !accountId) return null

  try {
    const slug = extractLinkedInIdentifier(linkedinUrl)
    if (!slug) {
      console.error('[Unipile] Cannot extract LinkedIn identifier from:', linkedinUrl)
      return null
    }

    const providerId = await resolveLinkedInProviderId(slug, accountId)
    if (!providerId) return null

    const res = await fetch(`https://${UNIPILE_DSN}/api/v1/users/invite`, {
      method: 'POST',
      headers: {
        'X-API-KEY': UNIPILE_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        account_id: accountId,
        provider_id: providerId,
      }),
    })

    if (!res.ok) {
      const body = await res.text()
      console.error(`[Unipile] Invite failed ${res.status}: ${body}`)
      const restriction = detectRestriction(res.status, body)
      if (restriction) return { restricted: true, reason: restriction }
      // Surface common non-restriction Unipile failures (LinkedIn rate-limits,
      // already-connected, etc.) as restrictions so the caller can display a
      // specific message. The reason string here is the Unipile error type
      // (e.g. `already_invited_recently`) so callers can match on it.
      try {
        const parsed = JSON.parse(body)
        const type = typeof parsed?.type === 'string' ? parsed.type.replace(/^errors\//, '') : null
        if (type) return { restricted: true, reason: type }
      } catch {
        /* body wasn't JSON, fall through */
      }
      return null
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json()
    return {
      messageId: data.message_id || data.id || '',
      chatId: data.chat_id || '',
    }
  } catch (error) {
    console.error('[Unipile] Invite error:', error instanceof Error ? error.message : error)
    return null
  }
}

/**
 * Send a LinkedIn message via Unipile (to an existing connection).
 * @param linkedinUrl — the contact's LinkedIn profile URL
 * @param message — the message body
 */
export async function sendLinkedInMessage(
  linkedinUrl: string,
  message: string,
  userId?: string,
): Promise<LinkedInSendResult> {
  const accountId = await getLinkedInAccountId(userId)
  if (!UNIPILE_DSN || !UNIPILE_API_KEY || !accountId) return null

  try {
    const slug = extractLinkedInIdentifier(linkedinUrl)
    if (!slug) return null

    // `attendees_ids` must be a LinkedIn URN (ACo… / ACw… / AE…), not the
    // public slug — same resolution path as `sendLinkedInInvite`.
    const providerId = await resolveLinkedInProviderId(slug, accountId)
    if (!providerId) return null

    // Start a chat (Unipile auto-detects an existing chat with this attendee
    // and posts the message there instead of creating a duplicate).
    const res = await fetch(`https://${UNIPILE_DSN}/api/v1/chats`, {
      method: 'POST',
      headers: {
        'X-API-KEY': UNIPILE_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        account_id: accountId,
        attendees_ids: [providerId],
        text: message,
      }),
    })

    if (!res.ok) {
      const body = await res.text()
      console.error(`[Unipile] LinkedIn msg failed ${res.status}: ${body}`)
      const restriction = detectRestriction(res.status, body)
      if (restriction) return { restricted: true, reason: restriction }
      try {
        const parsed = JSON.parse(body)
        const type = typeof parsed?.type === 'string' ? parsed.type.replace(/^errors\//, '') : null
        if (type) return { restricted: true, reason: type }
      } catch {
        /* not JSON */
      }
      return null
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json()
    const messageId = data.message_id || data.id || ''
    const chatId = data.chat_id || ''

    // Store in messages table
    try {
      const uid = userId || (await requireUser()).userId
      const user = await prisma.user.findUnique({
        where: { id: uid },
        select: { workspace_id: true },
      })
      const wsId = user?.workspace_id || uid
      const contact = await prisma.contact.findFirst({
        where: { linkedin_url: { contains: slug } },
        select: { id: true, lead_id: true },
      })
      await prisma.message.create({
        data: {
          workspace_id: wsId,
          user_id: uid,
          lead_id: contact?.lead_id || null,
          contact_id: contact?.id || null,
          channel: 'linkedin_message',
          direction: 'sent',
          body: message,
          unipile_message_id: messageId,
          unipile_chat_id: chatId,
        },
      })
    } catch {
      /* don't fail the send */
    }

    return { messageId, chatId }
  } catch (error) {
    console.error('[Unipile] LinkedIn msg error:', error instanceof Error ? error.message : error)
    return null
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// TRACKING — Check connection acceptance, replies & opens
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Check if a LinkedIn connection invitation was accepted.
 * Looks up the contact's profile and checks the relationship status.
 */
export async function checkConnectionAccepted(
  linkedinUrl: string,
  userId?: string,
): Promise<boolean> {
  const accountId = await getLinkedInAccountId(userId)
  if (!UNIPILE_DSN || !UNIPILE_API_KEY || !accountId) return false

  const uid = await resolveUserId(userId)
  await recordLinkedInActionForUser(uid, 'profile_view', 'checkConnectionAccepted')

  try {
    const identifier = extractLinkedInIdentifier(linkedinUrl)
    if (!identifier) return false

    // Get the user's profile to check connection status
    const res = await fetch(
      `https://${UNIPILE_DSN}/api/v1/users/${identifier}?account_id=${accountId}`,
      { headers: { 'X-API-KEY': UNIPILE_API_KEY } },
    )

    if (!res.ok) {
      const errBody = await res.text()
      await tripCooldownIfRestricted(uid, res.status, errBody, 'checkConnectionAccepted')
      return false
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json()

    // Unipile's LinkedIn profile schema reports the network distance as
    // `network_distance: "FIRST_DEGREE" | "SECOND_DEGREE" | ...`. We
    // intentionally accept several historical field names + a boolean
    // fallback so a future schema change won't silently break detection.
    const distance = (
      data.network_distance ||
      data.relationship ||
      data.connection_status ||
      data.distance ||
      data.connection_degree ||
      ''
    )
      .toString()
      .toLowerCase()
    const isFirstDegree =
      distance === 'first_degree' ||
      distance === 'first' ||
      distance === 'connected' ||
      distance === '1' ||
      data.is_relationship === true ||
      data.is_connection === true
    return isFirstDegree
  } catch {
    return false
  }
}

/**
 * Check if a LinkedIn chat received a reply from the contact.
 * Returns the reply message text or null.
 */
export async function checkLinkedInReply(
  chatId: string,
  userId?: string,
): Promise<{ replied: boolean; replyText?: string } | null> {
  const accountId = await getLinkedInAccountId(userId)
  if (!UNIPILE_DSN || !UNIPILE_API_KEY || !accountId || !chatId) return null

  const uid = await resolveUserId(userId)
  await recordLinkedInActionForUser(uid, 'reply_check', 'checkLinkedInReply')

  try {
    const res = await fetch(`https://${UNIPILE_DSN}/api/v1/chats/${chatId}/messages`, {
      headers: { 'X-API-KEY': UNIPILE_API_KEY },
    })

    if (!res.ok) {
      const errBody = await res.text()
      await tripCooldownIfRestricted(uid, res.status, errBody, 'checkLinkedInReply')
      return null
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json()
    const messages = data.items || data.messages || []

    // Check if any message is NOT from us (i.e., from the contact)
    // Unipile marks the sender — look for messages where is_sender is false
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const reply = messages.find((m: any) => m.is_sender === false || m.from_me === false)
    if (reply) {
      return { replied: true, replyText: reply.text || reply.body || '' }
    }

    return { replied: false }
  } catch {
    return null
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// CONVERSATION HISTORY — Fetch full conversation for follow-up context
// ═══════════════════════════════════════════════════════════════════════════

export interface ConversationMessage {
  id: string
  sender: 'me' | 'contact'
  channel: 'email' | 'linkedin'
  subject?: string
  body: string
  date: string
  opened?: boolean
}

/**
 * Get LinkedIn conversation history from a chat.
 */
export async function getLinkedInConversation(
  chatId: string,
  userId?: string,
): Promise<ConversationMessage[]> {
  const accountId = await getLinkedInAccountId(userId)
  if (!UNIPILE_DSN || !UNIPILE_API_KEY || !accountId || !chatId) return []

  const uid = await resolveUserId(userId)
  await recordLinkedInActionForUser(uid, 'reply_check', 'getLinkedInConversation')

  try {
    const res = await fetch(`https://${UNIPILE_DSN}/api/v1/chats/${chatId}/messages`, {
      headers: { 'X-API-KEY': UNIPILE_API_KEY },
    })
    if (!res.ok) {
      const errBody = await res.text()
      await tripCooldownIfRestricted(uid, res.status, errBody, 'getLinkedInConversation')
      return []
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json()
    const messages = data.items || data.messages || []

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return messages.map((m: any) => ({
      id: m.id || '',
      sender: m.is_sender === true || m.from_me === true ? ('me' as const) : ('contact' as const),
      channel: 'linkedin' as const,
      body: m.text || m.body || '',
      date: m.created_at || m.date || '',
    }))
  } catch {
    return []
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// SALES NAVIGATOR — Import saved searches & lead lists
// ═══════════════════════════════════════════════════════════════════════════

export interface SalesNavPosition {
  companyName: string | null
  companyId: string | null
  companyLinkedinUrl: string | null
  companyDescription: string | null
  companyLocation: string | null
  companyIndustry: string | null
  companyHeadcount: { min: number; max: number } | null
  role: string | null
}

export interface SalesNavPersonResult {
  name: string
  firstName: string | null
  lastName: string | null
  headline: string | null
  linkedinUrl: string | null
  location: string | null
  positions: SalesNavPosition[]
}

export interface SalesNavSearchResult {
  people: SalesNavPersonResult[]
  cursor: string | null
  totalCount: number | null
}

/**
 * Search Sales Navigator via a saved search / lead list URL.
 * Unipile accepts the full Sales Navigator URL and handles it.
 */
export async function searchSalesNavigator(
  input: { url?: string; savedSearchId?: string },
  options?: { cursor?: string; userId?: string },
): Promise<SalesNavSearchResult> {
  const accountId = await getLinkedInAccountId(options?.userId)
  if (!UNIPILE_DSN || !UNIPILE_API_KEY || !accountId) {
    console.warn('[Unipile] Missing config — skipping Sales Navigator search')
    return { people: [], cursor: null, totalCount: null }
  }

  const uid = await resolveUserId(options?.userId)
  await recordLinkedInActionForUser(uid, 'import', 'searchSalesNavigator')

  try {
    const url = `https://${UNIPILE_DSN}/api/v1/linkedin/search?account_id=${accountId}`

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const body: Record<string, any> = {
      api: 'sales_navigator',
      category: 'people',
    }
    if (input.savedSearchId) body.saved_search_id = input.savedSearchId
    else if (input.url) body.url = input.url
    if (options?.cursor) body.cursor = options.cursor

    console.log(
      `[Unipile] Sales Navigator search${options?.cursor ? ' (page ' + options.cursor + ')' : ''}`,
    )

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'X-API-KEY': UNIPILE_API_KEY,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    })

    if (!res.ok) {
      const text = await res.text()
      console.error(`[Unipile] Sales Navigator HTTP ${res.status}: ${text}`)
      await tripCooldownIfRestricted(uid, res.status, text, 'searchSalesNavigator')
      return { people: [], cursor: null, totalCount: null }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json()
    const items = data.items || []
    const nextCursor = data.cursor || null
    const totalCount = data.paging?.total_count ?? null

    // Log first result raw for debugging
    if (items[0]) {
      console.log('[Unipile] Sales Navigator raw first result:', JSON.stringify(items[0], null, 2))
    }

    console.log(
      `[Unipile] Sales Navigator: ${items.length} results, total: ${totalCount ?? '?'}, cursor: ${nextCursor ? 'yes' : 'no'}`,
    )

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const people: SalesNavPersonResult[] = items.map((p: any) => {
      const profileUrl =
        p.public_profile_url ||
        (p.public_identifier ? `https://www.linkedin.com/in/${p.public_identifier}` : null)

      // Extract positions from current_positions or positions
      const rawPositions = p.current_positions || p.positions || []
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const positions: SalesNavPosition[] = rawPositions.map((pos: any) => ({
        companyName: pos.company || null,
        companyId: pos.company_id || null,
        companyLinkedinUrl:
          pos.company_url && !pos.company_url.includes('/sales/') ? pos.company_url : null,
        companyDescription: pos.company_description || null,
        companyLocation: pos.location || null,
        companyIndustry: Array.isArray(pos.industry) ? pos.industry[0] : pos.industry || null,
        companyHeadcount: pos.company_headcount || null,
        role: pos.role || pos.position || null,
      }))

      return {
        name: p.name || [p.first_name, p.last_name].filter(Boolean).join(' ') || '',
        firstName: p.first_name || null,
        lastName: p.last_name || null,
        headline: p.headline || null,
        linkedinUrl: profileUrl ? profileUrl.split('?')[0] : null,
        location: p.location || null,
        positions,
      }
    })

    return { people, cursor: nextCursor, totalCount }
  } catch (error) {
    console.error(
      '[Unipile] Sales Navigator error:',
      error instanceof Error ? error.message : error,
    )
    return { people: [], cursor: null, totalCount: null }
  }
}

// ─── Helpers ───────────────────────────────────────────────────────────────

export function extractLinkedInIdentifier(url: string): string | null {
  const match = url.match(/linkedin\.com\/in\/([^/?]+)/)
  return match ? match[1] : null
}
