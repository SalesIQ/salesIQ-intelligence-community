// ============================================
// Pure website scraping enrichment helper.
//
// Takes a domain and returns the contact fields that could be extracted
// (phone, email, address). Does NOT write to the database — the caller
// decides whether to apply the result to a Lead or a GlobalCompany.
//
// Non-throwing: scraping errors return empty result with botProtected flag
// when applicable, so the caller can differentiate between "no data found"
// and "couldn't access the site".
// ============================================

import { extractContactFromWebsite } from '@/lib/website-scraper'

export interface WebsiteEnrichmentInput {
  /** Required — nothing to scrape without a domain. */
  domain: string
}

export interface WebsiteEnrichmentResult {
  phone?: string
  /** Email is lead-scoped (not firmographic), but we surface it so the caller can route it. */
  email?: string
  address?: string
  /** True if the site was protected by a bot detection wall (Cloudflare, etc). */
  botProtected?: boolean
}

/**
 * Scrape a company website for contact info. Always returns an object — never throws.
 */
export async function enrichFromWebsite(
  input: WebsiteEnrichmentInput,
): Promise<WebsiteEnrichmentResult> {
  if (!input.domain) return {}

  try {
    console.log(`[enrichment/website] Scraping ${input.domain}`)
    const info = await extractContactFromWebsite(input.domain)

    if (info.botProtected) {
      console.log(`[enrichment/website] ${input.domain}: bot protected`)
      return { botProtected: true }
    }

    const result: WebsiteEnrichmentResult = {}
    if (info.phone) result.phone = info.phone
    if (info.email) result.email = info.email
    if (info.address) result.address = info.address

    console.log(`[enrichment/website] ${input.domain}: got fields`, Object.keys(result))
    return result
  } catch (error) {
    console.error('[enrichment/website] Error:', error instanceof Error ? error.message : error)
    return {}
  }
}
