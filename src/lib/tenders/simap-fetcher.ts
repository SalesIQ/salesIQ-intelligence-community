// ============================================
// Simap.ch tender fetcher
// Uses the official public v2 project-search API documented at
// https://int.simap.ch/api-doc/ (PROD: https://www.simap.ch/api/...)
//
// No authentication required for the public search endpoint.
// Rolling pagination via the `lastItem` cursor.
// ============================================

import type {
  FetcherResult,
  NormalizedTender,
  SimapProjectSearchItem,
  SimapSearchResponse,
} from './types'

const SIMAP_BASE = 'https://www.simap.ch/api/publications/v2/project/project-search'
const PAGE_LIMIT_SAFETY = 20 // hard cap on paginated pages per run to avoid runaway loops

/**
 * Fetch all simap publications newer than `since` (Date).
 * Uses rolling pagination until no `lastItem` is returned.
 */
export async function fetchSimapTenders(since: Date): Promise<FetcherResult> {
  const result: FetcherResult = {
    source: 'SIMAP',
    fetched: 0,
    errors: 0,
    tenders: [],
  }

  const fromDate = formatDate(since)
  const untilDate = formatDate(new Date())

  let lastItem: string | null = null
  let pageCount = 0

  try {
    while (pageCount < PAGE_LIMIT_SAFETY) {
      const url = buildSearchUrl({
        newestPublicationFrom: fromDate,
        newestPublicationUntil: untilDate,
        orderAddressCountryOnlySwitzerland: true,
        lastItem,
      })

      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'SalesIQ/1.0' },
        signal: AbortSignal.timeout(15000),
      })

      if (!res.ok) {
        console.error(`[simap] HTTP ${res.status} at page ${pageCount}: ${url}`)
        result.errors++
        break
      }

      const data = (await res.json()) as SimapSearchResponse
      const items = data.projects ?? []

      for (const item of items) {
        const details = await fetchSimapDetails(item.id, item.publicationId)
        const normalized = normalizeSimapItem(item, details)
        if (normalized) {
          result.tenders.push(normalized)
          result.fetched++
        }
        // Gentle rate limit between detail fetches
        await new Promise((r) => setTimeout(r, 100))
      }

      // Rolling pagination: continue only if server returned a new lastItem
      const nextItem = data.pagination?.lastItem ?? null
      if (!nextItem || items.length === 0) break
      lastItem = nextItem
      pageCount++

      // Gentle rate limit between pages
      await new Promise((r) => setTimeout(r, 500))
    }

    console.log(`[simap] Fetched ${result.fetched} tenders across ${pageCount + 1} pages`)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    console.error(`[simap] Fetch error:`, msg)
    result.errors++
  }

  return result
}

// ── Detail fetcher ───────────────────────────────────────────────────────────

export interface SimapDetails {
  description: string | null
  cpvCodes: string[]
  deadline: Date | null
  contactName: string | null
  contactEmail: string | null
  contactPhone: string | null
  awardDate: Date | null
  awardVendors: AwardVendor[] | null
  numberOfBids: number | null
}

export interface AwardVendor {
  name: string
  street: string | null
  city: string | null
  postalCode: string | null
  canton: string | null
  country: string | null
  price: number | null
  currency: string | null
}

/**
 * Fetch publication details for a project: description, CPV codes, deadline,
 * contact info, and award vendors (for adjudication tenders).
 * Returns null on failure — we still have the search-level data as fallback.
 */
export async function fetchSimapDetails(
  projectId: string,
  publicationId: string,
): Promise<SimapDetails | null> {
  try {
    const url = `https://www.simap.ch/api/publications/v1/project/${projectId}/publication-details/${publicationId}`
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'SalesIQ/1.0' },
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) return null

    const data = await res.json()
    const procurement = data.procurement || {}
    const projectInfo = data['project-info'] || {}
    const decision = data.decision || {}

    // Description from orderDescription (multilingual)
    const description = pickLocalized(procurement.orderDescription) || null
    const cleanDescription = description
      ? description
          .replace(/<[^>]+>/g, '')
          .replace(/\s+/g, ' ')
          .trim()
      : null

    // CPV codes: main + additional
    const cpvCodes: string[] = []
    if (procurement.cpvCode?.code) cpvCodes.push(procurement.cpvCode.code)
    if (Array.isArray(procurement.additionalCpvCodes)) {
      for (const c of procurement.additionalCpvCodes) {
        if (c.code) cpvCodes.push(c.code)
      }
    }

    // Deadline
    const dates = data.dates || projectInfo.dates || {}
    const deadlineRaw = dates.offerDeadline || dates.applicationDeadline || null
    const deadline = deadlineRaw ? new Date(deadlineRaw) : null

    // Contact from procOfficeAddress
    const office = projectInfo.procOfficeAddress || {}
    const contactName = pickLocalized(office.contactPerson) || null
    const contactEmail = office.email || null
    const contactPhone = office.phone || null

    // Award vendors (only for pubType = award)
    let awardVendors: AwardVendor[] | null = null
    if (Array.isArray(decision.vendors) && decision.vendors.length > 0) {
      awardVendors = decision.vendors.map((v: Record<string, unknown>) => {
        const addr = (v.vendorAddress || {}) as Record<string, unknown>
        const price = (v.price || {}) as Record<string, unknown>
        return {
          name: (v.vendorName as string) || 'Inconnu',
          street: (addr.street as string) || null,
          city: (addr.city as string) || null,
          postalCode: (addr.postalCode as string) || null,
          canton: (addr.cantonId as string) || null,
          country: (addr.countryId as string) || null,
          price: typeof price.price === 'number' ? price.price : null,
          currency: (price.currency as string) || null,
        }
      })
    }

    const awardDateRaw = decision.awardDecisionDate || null
    const awardDate = awardDateRaw ? new Date(awardDateRaw + 'T00:00:00Z') : null
    const numberOfBids =
      typeof decision.numberOfSubmissions === 'number' ? decision.numberOfSubmissions : null

    return {
      description: cleanDescription,
      cpvCodes: [...new Set(cpvCodes)],
      deadline: deadline && !isNaN(deadline.getTime()) ? deadline : null,
      contactName,
      contactEmail,
      contactPhone,
      awardDate: awardDate && !isNaN(awardDate.getTime()) ? awardDate : null,
      awardVendors,
      numberOfBids,
    }
  } catch (err) {
    console.error(
      `[simap] Detail fetch error for ${projectId}:`,
      err instanceof Error ? err.message : err,
    )
    return null
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function buildSearchUrl(params: {
  newestPublicationFrom: string
  newestPublicationUntil: string
  orderAddressCountryOnlySwitzerland: boolean
  lastItem: string | null
}): string {
  const u = new URL(SIMAP_BASE)
  u.searchParams.set('newestPublicationFrom', params.newestPublicationFrom)
  u.searchParams.set('newestPublicationUntil', params.newestPublicationUntil)
  if (params.orderAddressCountryOnlySwitzerland) {
    u.searchParams.set('orderAddressCountryOnlySwitzerland', 'true')
  }
  if (params.lastItem) u.searchParams.set('lastItem', params.lastItem)
  return u.toString()
}

function formatDate(d: Date): string {
  return d.toISOString().slice(0, 10) // YYYY-MM-DD
}

/**
 * Pick the best-available localized label from a simap multilingual map.
 * Priority: fr > de > it > en. Returns null if all slots are empty.
 */
function pickLocalized(
  labels: Record<'de' | 'fr' | 'it' | 'en', string | null> | null | undefined,
): string | null {
  if (!labels) return null
  return labels.fr || labels.de || labels.it || labels.en || null
}

function normalizeSimapItem(
  item: SimapProjectSearchItem,
  details: SimapDetails | null,
): NormalizedTender | null {
  const title = pickLocalized(item.title)
  if (!title) return null // skip items without any usable title

  const buyerName = pickLocalized(item.procOfficeName) || 'Organisation inconnue'

  const country = item.orderAddress?.countryId || 'CH'
  const canton = item.orderAddress?.cantonId || null

  // Language of preference
  const lang = item.title.fr ? 'fr' : item.title.de ? 'de' : item.title.it ? 'it' : 'en'

  // Public source URL for the tender. simap uses /project-detail/<projectId>.
  const sourceUrl = `https://www.simap.ch/de/project-detail/${item.id}`

  const publishedAt = new Date(item.publicationDate + 'T00:00:00Z')
  if (isNaN(publishedAt.getTime())) return null

  return {
    externalId: `${item.publicationId}`,
    source: 'SIMAP',
    title: title.slice(0, 500),
    description: details?.description?.slice(0, 5000) || null,
    sourceUrl,
    buyerName: buyerName.slice(0, 255),
    buyerCountry: country,
    buyerRegion: canton,
    buyerType: null,
    cpvCodes: details?.cpvCodes || [],
    categoryLabel: item.projectSubType || item.projectType || null,
    budgetMin: null,
    budgetMax: null,
    currency: 'CHF',
    publishedAt,
    deadline: details?.deadline || null,
    contactName: details?.contactName || null,
    contactEmail: details?.contactEmail || null,
    contactPhone: details?.contactPhone || null,
    awardDate: details?.awardDate || null,
    awardVendors: details?.awardVendors || null,
    numberOfBids: details?.numberOfBids || null,
    language: lang,
    status: mapSimapPubTypeToStatus(item.pubType),
    rawData: item as unknown as Record<string, unknown>,
  }
}

/**
 * simap pubType values we care about:
 *  - "tender", "invitation", "competition_invitation" → OPEN (still accepting offers)
 *  - "award" → AWARDED
 *  - "abandonment", "cancellation" → CANCELLED
 *  - anything else → OPEN (safe default)
 */
function mapSimapPubTypeToStatus(pubType: string): NormalizedTender['status'] {
  const t = pubType.toLowerCase()
  if (t === 'award') return 'AWARDED'
  if (t === 'abandonment' || t === 'cancellation') return 'CANCELLED'
  return 'OPEN'
}
