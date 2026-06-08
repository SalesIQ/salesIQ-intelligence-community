// ============================================
// Platform domain blocklist for global company dedup
//
// Some domains belong to platforms where many independent businesses list
// themselves (Doctolib, LinkedIn, Facebook, Booking, etc.). Scrapers often
// capture the platform URL as the "domain" of a lead, but that's not the
// actual company's website — using it as a dedup key would merge unrelated
// businesses into the same GlobalCompany.
//
// Rule: if a domain is in this list AND the company name is not the platform
// itself, we treat the domain as missing for matching and storage purposes.
// ============================================

// Inline domain normalization to avoid circular import with upsert.ts.
// Keep in sync with normalizeDomain in upsert.ts.
function normalizePlatformDomain(raw: string): string | null {
  if (!raw) return null
  const withoutProtocol = raw.replace(/^https?:\/\//i, '')
  const withoutWww = withoutProtocol.replace(/^www\./i, '')
  const onlyHost = withoutWww.split('/')[0].split('?')[0]
  const cleaned = onlyHost.trim().toLowerCase()
  if (!cleaned.includes('.')) return null
  return cleaned
}

/**
 * Map of platform domain → canonical owner name fragment(s).
 * A company whose name contains one of these fragments IS the platform and
 * legitimately owns the domain (e.g. "Doctolib" with domain "doctolib.fr").
 * Any other company using this domain is a false match.
 */
const PLATFORM_DOMAINS: Record<string, string[]> = {
  // Booking / marketplace / listing platforms
  'doctolib.fr': ['doctolib'],
  'doctolib.com': ['doctolib'],
  'doctolib.de': ['doctolib'],
  'booking.com': ['booking.com', 'booking holdings'],
  'airbnb.com': ['airbnb'],
  'airbnb.fr': ['airbnb'],
  'tripadvisor.com': ['tripadvisor'],
  'tripadvisor.fr': ['tripadvisor'],
  'yelp.com': ['yelp'],
  'pagesjaunes.fr': ['pagesjaunes', 'solocal'],

  // Social networks
  'linkedin.com': ['linkedin'],
  'facebook.com': ['facebook', 'meta'],
  'instagram.com': ['instagram', 'meta'],
  'twitter.com': ['twitter', 'x corp'],
  'x.com': ['x corp', 'twitter'],
  'tiktok.com': ['tiktok', 'bytedance'],
  'youtube.com': ['youtube', 'google'],

  // Google / Microsoft properties
  'google.com': ['google', 'alphabet'],
  'maps.google.com': ['google'],
  'business.google.com': ['google'],
  'sites.google.com': ['google'],

  // E-commerce marketplaces
  'amazon.com': ['amazon'],
  'amazon.fr': ['amazon'],
  'amazon.de': ['amazon'],
  'etsy.com': ['etsy'],
  'ebay.com': ['ebay'],
  'ebay.fr': ['ebay'],

  // Website builders (not the site's owner's domain)
  'shopify.com': ['shopify'],
  'wix.com': ['wix'],
  'wordpress.com': ['automattic', 'wordpress'],
  'squarespace.com': ['squarespace'],
  'weebly.com': ['weebly'],
  'webflow.io': ['webflow'],
  'github.io': ['github'],

  // Other
  'medium.com': ['medium', 'a medium corp'],
  'substack.com': ['substack'],
  'notion.site': ['notion labs'],
}

/**
 * Returns true if the domain is a known platform AND the company name does
 * not match the platform's actual owner.
 *
 * Examples:
 *   isPlatformDomain('doctolib.fr', 'Cabinet Dentaire Plaisir') → true  (wrong)
 *   isPlatformDomain('doctolib.fr', 'Doctolib')                 → false (legit)
 *   isPlatformDomain('bobst.com', 'Bobst')                      → false (not a platform)
 */
export function isPlatformDomain(
  domain: string | null | undefined,
  companyName?: string | null,
): boolean {
  if (!domain) return false
  const normalized = normalizePlatformDomain(domain)
  if (!normalized) return false

  const owners = PLATFORM_DOMAINS[normalized]
  if (!owners) return false

  // Domain is a platform — check if the company name is the platform itself
  if (!companyName) return true

  const normalizedName = companyName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()

  // If the name contains one of the owner fragments, it's the legit owner
  return !owners.some((owner) => normalizedName.includes(owner))
}

/**
 * Returns the raw list of platform domains (used by cleanup scripts).
 */
export function listPlatformDomains(): string[] {
  return Object.keys(PLATFORM_DOMAINS)
}
