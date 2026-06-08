// ============================================
// Pure LinkedIn enrichment helper.
//
// Takes a company name (and optional hints) and returns the fields that could
// be discovered via Unipile LinkedIn search + profile fetch. Does NOT write to
// the database — the caller decides whether to apply the result to a Lead
// (via syncLeadEnrichment) or a GlobalCompany (via upsertGlobalCompany).
//
// Two-step process:
//   Step 0: resolve the LinkedIn company identifier (URL or ID) via search if not provided
//   Step 1: fetch the full profile to extract domain, phone, employee count
//
// Non-throwing: any Unipile or network failure returns an empty/partial result
// so the caller can continue the overall enrichment pipeline.
// ============================================

import { searchLinkedInCompany, getLinkedInCompanyProfile } from '@/lib/unipile'
import { isPlatformDomain } from '@/lib/global-companies/platform-domains'

export interface LinkedInEnrichmentInput {
  /** Company name — required for search if linkedinUrl is not provided. */
  name: string
  /** Optional country hint for disambiguating search results. */
  country?: string | null
  /** If the LinkedIn company URL is already known, Step 0 is skipped. */
  existingLinkedinUrl?: string | null
  /** If the LinkedIn company ID is already known (Unipile internal). */
  existingLinkedinCompanyId?: string | null
  /** Optional Unipile userId override — defaults to current workspace user. */
  userId?: string
}

export interface LinkedInEnrichmentResult {
  /** LinkedIn public company URL (e.g. https://linkedin.com/company/acme). */
  linkedinUrl?: string
  /** Unipile internal company id (string form). */
  linkedinCompanyId?: string
  /** Extracted domain from the profile's website field. */
  domain?: string
  /** Phone number from the profile. */
  phone?: string
  /** Employee count (integer) from the profile. */
  employeeCount?: number
  /** Industry / sector from LinkedIn profile. */
  industry?: string
}

/**
 * Run LinkedIn enrichment. Always returns an object (possibly empty) — never throws.
 */
export async function enrichFromLinkedIn(
  input: LinkedInEnrichmentInput,
): Promise<LinkedInEnrichmentResult> {
  const result: LinkedInEnrichmentResult = {}

  try {
    let linkedinUrl = input.existingLinkedinUrl || null
    let companyId = input.existingLinkedinCompanyId || null

    // ── Step 0: find identifier if missing ──────────────────────────────────
    if (!linkedinUrl && !companyId) {
      console.log(`[enrichment/linkedin] Step 0: searching for "${input.name}"`)
      const found = await searchLinkedInCompany(input.name, {
        country: input.country || undefined,
        userId: input.userId,
      })

      if (found.url) {
        result.linkedinUrl = found.url
        linkedinUrl = found.url
      }
      if (found.companyId) {
        result.linkedinCompanyId = found.companyId
        companyId = found.companyId
      }
      if (!linkedinUrl && !companyId) {
        console.log(`[enrichment/linkedin] Step 0: nothing found for "${input.name}"`)
        return result
      }
    }

    // ── Step 1: fetch full company profile ──────────────────────────────────
    // Prefer companyId (works reliably with Unipile), fallback to URL slug
    const identifier = companyId || linkedinUrl!
    console.log(`[enrichment/linkedin] Step 1: fetching profile "${identifier}"`)
    const profile = await getLinkedInCompanyProfile(identifier, input.userId)

    if (!profile) {
      console.log(`[enrichment/linkedin] Step 1: profile not found`)
      return result
    }

    // Extract domain from website field, scrubbing platform domains
    if (profile.website) {
      const extracted = extractDomainFromWebsite(profile.website)
      if (extracted && !isPlatformDomain(extracted, input.name)) {
        result.domain = extracted
      }
    }

    if (profile.profileUrl) result.linkedinUrl = profile.profileUrl
    if (profile.phone) result.phone = profile.phone
    if (profile.employeeCount) result.employeeCount = profile.employeeCount
    if (profile.industry) result.industry = profile.industry
    if (profile.id && !companyId) {
      result.linkedinCompanyId = String(profile.id)
    }

    console.log(`[enrichment/linkedin] Done: got fields`, Object.keys(result))
    return result
  } catch (error) {
    console.error('[enrichment/linkedin] Error:', error instanceof Error ? error.message : error)
    return result
  }
}

/**
 * Extract the hostname from a website URL, stripping protocol and www.
 * Lenient fallback if URL parsing fails (some LinkedIn websites are malformed).
 */
function extractDomainFromWebsite(website: string): string | null {
  try {
    const url = new URL(website.startsWith('http') ? website : `https://${website}`)
    return url.hostname.replace(/^www\./, '')
  } catch {
    return (
      website
        .replace(/^https?:\/\//, '')
        .replace(/^www\./, '')
        .split('/')[0] || null
    )
  }
}
