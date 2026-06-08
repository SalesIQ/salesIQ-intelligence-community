/**
 * Extract company contact info (phone, email, address) from website HTML.
 * No AI, just regex + HTML parsing.
 */

// ── Fetch helpers ─────────────────────────────────────────────────────────────

function isUnsafeUrl(urlStr: string): boolean {
  try {
    const url = new URL(urlStr)
    const hostname = url.hostname.toLowerCase()
    if (url.protocol !== 'https:') return true
    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1') return true
    const parts = hostname.split('.').map(Number)
    if (parts.length === 4 && parts.every((p) => !isNaN(p))) {
      if (
        parts[0] === 10 ||
        (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
        (parts[0] === 192 && parts[1] === 168)
      )
        return true
    }
    return false
  } catch {
    return true
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function detectJsRedirect(html: string, baseUrl: string): string | null {
  // Meta refresh: <meta http-equiv="refresh" content="0;url=/en">
  const metaMatch = html.match(
    /meta\s+http-equiv=["']refresh["']\s+content=["']\d+;\s*url=([^"']+)["']/i,
  )
  if (metaMatch) {
    try {
      return new URL(metaMatch[1], baseUrl).href
    } catch {
      /* ignore */
    }
  }

  // JS redirect: window.location = "/en" or window.location.href = "/en"
  const jsMatch = html.match(/window\.location(?:\.href)?\s*=\s*["']([^"']+)["']/i)
  if (jsMatch) {
    try {
      return new URL(jsMatch[1], baseUrl).href
    } catch {
      /* ignore */
    }
  }

  // JS redirect: location.replace("/en")
  const replaceMatch = html.match(/location\.replace\(["']([^"']+)["']\)/i)
  if (replaceMatch) {
    try {
      return new URL(replaceMatch[1], baseUrl).href
    } catch {
      /* ignore */
    }
  }

  return null
}

function isBotProtected(html: string, status: number): boolean {
  if (status === 429 || status === 403) return true
  if (
    html.includes('Security Checkpoint') ||
    html.includes('Vercel Security') ||
    html.includes('cf-browser-verification') ||
    html.includes('Checking your browser') ||
    html.includes('challenge-platform') ||
    html.includes('Just a moment...')
  )
    return true
  return false
}

async function fetchPage(url: string): Promise<{ html: string; text: string } | null> {
  if (isUnsafeUrl(url)) return null
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8,de;q=0.7',
      },
      signal: AbortSignal.timeout(8000),
      redirect: 'follow',
    })
    const html = await res.text()
    if (!res.ok || isBotProtected(html, res.status)) {
      console.log(`[Website Scraper] Bot protection detected for ${url} (HTTP ${res.status})`)
      return null
    }
    const text = stripHtml(html)

    // If page has very little content, check for JS/meta redirect
    if (text.length < 500) {
      const redirectUrl = detectJsRedirect(html, url)
      if (redirectUrl && redirectUrl !== url && !isUnsafeUrl(redirectUrl)) {
        console.log(`[Website Scraper] JS redirect detected: ${url} → ${redirectUrl}`)
        const res2 = await fetch(redirectUrl, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8,de;q=0.7',
          },
          signal: AbortSignal.timeout(8000),
          redirect: 'follow',
        })
        if (res2.ok) {
          const html2 = await res2.text()
          return { html: html2, text: stripHtml(html2) }
        }
      }

      // Also try /en, /fr if content is still thin and no redirect found
      if (!redirectUrl) {
        for (const suffix of ['/en', '/fr', '/de']) {
          const tryUrl = url.replace(/\/$/, '') + suffix
          try {
            const res3 = await fetch(tryUrl, {
              headers: {
                'User-Agent':
                  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
              },
              signal: AbortSignal.timeout(5000),
              redirect: 'follow',
            })
            if (res3.ok) {
              const html3 = await res3.text()
              const text3 = stripHtml(html3)
              if (text3.length > 500) {
                console.log(`[Website Scraper] Found content at ${tryUrl} (${text3.length} chars)`)
                return { html: html3, text: text3 }
              }
            }
          } catch {
            /* try next */
          }
        }
      }
    }

    return { html, text }
  } catch {
    return null
  }
}

// ── Contact page detection ────────────────────────────────────────────────────

const CONTACT_PAGE_PATTERNS = [
  // Match by href path
  /href=["']([^"']*(?:contact|nous-contacter|kontakt|about-us|a-propos|qui-sommes-nous|impressum|mentions-legales|mentions|imprint|ueber-uns|uber-uns|about|company|legal|get-in-touch|reach-us|joindre)[^"']*)["']/gi,
  // Match by link text (e.g. <a href="/xyz">Contact Us</a>)
  /href=["']([^"']+)["'][^>]*>\s*(?:Contact\s*(?:Us)?|Nous contacter|Kontakt|À propos|About|Impressum)\s*<\/a>/gi,
]

function findContactPageUrl(html: string, baseUrl: string): string | null {
  for (const pattern of CONTACT_PAGE_PATTERNS) {
    pattern.lastIndex = 0
    const matches = [...html.matchAll(pattern)]
    for (const match of matches) {
      const href = match[1]
      if (
        !href ||
        href.startsWith('#') ||
        href.startsWith('mailto:') ||
        href.startsWith('tel:') ||
        href.startsWith('javascript:')
      )
        continue
      // Skip social media links
      if (/facebook|twitter|linkedin|instagram|youtube|tiktok/i.test(href)) continue
      try {
        const url = new URL(href, baseUrl)
        // Only same domain
        if (url.hostname === new URL(baseUrl).hostname) {
          return url.href
        }
      } catch {
        continue
      }
    }
  }
  return null
}

// ── Schema.org JSON-LD extraction ─────────────────────────────────────────────

interface SchemaOrgData {
  phone?: string
  email?: string
  address?: string
}

function extractSchemaOrg(html: string): SchemaOrgData {
  const result: SchemaOrgData = {}
  // Find all JSON-LD blocks
  const ldMatches = html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )
  for (const m of ldMatches) {
    try {
      const data = JSON.parse(m[1])
      // Handle single object or array
      const objects = Array.isArray(data) ? data : [data]
      for (const obj of objects) {
        // Phone from Organization/LocalBusiness/ContactPoint
        if (obj.telephone && !result.phone) {
          result.phone = obj.telephone.trim()
        }
        if (obj.contactPoint) {
          const points = Array.isArray(obj.contactPoint) ? obj.contactPoint : [obj.contactPoint]
          for (const cp of points) {
            if (cp.telephone && !result.phone) result.phone = cp.telephone.trim()
            if (cp.email && !result.email) result.email = cp.email.trim()
          }
        }
        // Email
        if (obj.email && !result.email) result.email = obj.email.trim()
        // Address
        if (obj.address && !result.address) {
          if (typeof obj.address === 'string') {
            result.address = obj.address.trim()
          } else if (obj.address.streetAddress) {
            const parts = [
              obj.address.streetAddress,
              obj.address.postalCode,
              obj.address.addressLocality,
              obj.address.addressCountry,
            ].filter(Boolean)
            result.address = parts.join(', ')
          }
        }
      }
    } catch {
      /* invalid JSON-LD, skip */
    }
  }
  return result
}

// ── Phone extraction ──────────────────────────────────────────────────────────

const PHONE_PATTERNS = [
  // International formats with country code
  /(?:\+|00)\s*(?:33|41|49|32|352|39|44|43|377|34|351|30|31|45|46|47|48|36|40|420|421)\s*[\s.(/-]*\d[\d\s.()\-/]{6,16}\d/g,
  // French local: 01-09 formats
  /\b0[1-9][\s.-]?\d{2}[\s.-]?\d{2}[\s.-]?\d{2}[\s.-]?\d{2}\b/g,
  // Swiss local: 0XX XXX XX XX
  /\b0\d{2}[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/g,
]

function extractPhones(text: string): string[] {
  const phones = new Set<string>()
  const lowerText = text.toLowerCase()

  for (const pattern of PHONE_PATTERNS) {
    pattern.lastIndex = 0
    const matches = text.matchAll(pattern)
    for (const match of matches) {
      const phone = match[0].trim()
      const pos = match.index || 0
      const context = lowerText.slice(Math.max(0, pos - 30), pos + phone.length + 30)
      // Skip fax numbers
      if (/fax/i.test(context)) continue
      // Skip SVG/CSS coordinates (contain decimal points like "6.29544")
      if (/\d+\.\d{3,}/.test(phone)) continue
      // Skip if surrounded by SVG/path context
      if (/viewbox|svg|path|d="|transform|translate|scale|rotate|matrix/i.test(context)) continue
      // Clean up
      const cleaned = phone.replace(/[^\d+]/g, '')
      if (cleaned.length >= 8 && cleaned.length <= 16) {
        phones.add(phone)
      }
    }
  }
  return [...phones]
}

// ── Email extraction ──────────────────────────────────────────────────────────

const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g
const PRIORITY_PREFIXES = [
  'info',
  'contact',
  'hello',
  'office',
  'sales',
  'commercial',
  'admin',
  'accueil',
  'reception',
]
const EXCLUDED_PREFIXES = [
  'noreply',
  'no-reply',
  'unsubscribe',
  'privacy',
  'mailer-daemon',
  'postmaster',
]

function extractEmailsFromHtml(html: string): string[] {
  // Extract emails from mailto: links (often not visible in stripped text)
  const mailtoEmails: string[] = []
  const mailtoMatches = html.matchAll(/mailto:([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi)
  for (const m of mailtoMatches) {
    const email = m[1].toLowerCase()
    if (!EXCLUDED_PREFIXES.some((p) => email.startsWith(p))) {
      mailtoEmails.push(email)
    }
  }
  return mailtoEmails
}

function extractEmails(text: string): string[] {
  const matches = text.matchAll(EMAIL_PATTERN)
  const emails: string[] = []

  for (const match of matches) {
    const email = match[0].toLowerCase()
    // Skip image files
    if (/\.(png|jpg|jpeg|gif|svg|webp|ico)$/i.test(email)) continue
    // Skip excluded
    if (EXCLUDED_PREFIXES.some((p) => email.startsWith(p))) continue
    emails.push(email)
  }

  // Sort: priority prefixes first
  emails.sort((a, b) => {
    const aPriority = PRIORITY_PREFIXES.some((p) => a.startsWith(p + '@'))
    const bPriority = PRIORITY_PREFIXES.some((p) => b.startsWith(p + '@'))
    if (aPriority && !bPriority) return -1
    if (!aPriority && bPriority) return 1
    return 0
  })

  // Deduplicate
  return [...new Set(emails)]
}

// ── Address extraction ────────────────────────────────────────────────────────

const STREET_TYPES =
  'rue|avenue|boulevard|blvd|chemin|place|route|impasse|allée|passage|quai|cours|voie|square|rte|av|ch\\.'
const STREET_TYPES_DE = 'strasse|straße|weg|platz|gasse|ring|damm|allee|ufer'

const COUNTRY_PREFIX = '(?:CH-?|MC-?|F-?|D-?|L-?|B-?|A-?|I-?)'

const ADDRESS_PATTERNS = [
  // French: number + street type + ... + postal code 5 digits + city
  new RegExp(
    `\\d{1,4}[\\s,]+(?:${STREET_TYPES})\\s+[^,\\n]{3,40}[\\s,]+${COUNTRY_PREFIX}?\\d{4,5}\\s+[A-ZÀ-Ü][a-zà-ü\\s-]{2,30}`,
    'gi',
  ),
  // French/Swiss: street type + name + number + ... + postal code 4-5 digits + city (multiline friendly)
  new RegExp(
    `(?:${STREET_TYPES})\\s+[^,\\n]{2,40}\\s+\\d{1,4}[A-Za-z]?[\\s,]+${COUNTRY_PREFIX}?\\d{4,5}\\s+[A-ZÀ-Ü][a-zà-ü\\s-]{2,30}`,
    'gi',
  ),
  // Swiss/German: Namestrasse XX, XXXX City
  new RegExp(
    `[A-ZÀ-Ü][a-zà-ü]+(?:${STREET_TYPES_DE})\\s+\\d{1,4}[A-Za-z]?[\\s,]+${COUNTRY_PREFIX}?\\d{4}\\s+[A-ZÀ-Ü][a-zà-ü\\s-]{2,30}`,
    'gi',
  ),
  // Swiss/Monaco generic: Name Name XX, XXXX City (e.g. "Route des Jeunes 5D 1227 Les Acacias")
  new RegExp(
    `[A-ZÀ-Ü][a-zà-ü]+(?:\\s+[a-zà-ü]+){0,3}\\s+\\d{1,4}[A-Za-z]?\\s+${COUNTRY_PREFIX}?\\d{4,5}\\s+[A-ZÀ-Ü][a-zà-ü\\s-]{2,30}`,
    'g',
  ),
  // Generic: any street type + content + postal code 4-5 digits + city
  new RegExp(
    `(?:${STREET_TYPES}|${STREET_TYPES_DE})\\s+[^,\\n]{3,40}[\\s,]+${COUNTRY_PREFIX}?\\d{4,5}\\s+[A-ZÀ-Ü][a-zà-ü\\s-]{2,30}`,
    'gi',
  ),
  // Fallback: postal code 4-5 digits + City on its own line (common in footers)
  new RegExp(
    `${COUNTRY_PREFIX}?\\d{4,5}\\s+[A-ZÀ-Ü][a-zà-ü\\s-]{2,30}(?:,\\s*(?:Suisse|Schweiz|Switzerland|France|Deutschland|Monaco|Italia|Österreich|Belgique|Luxembourg))?`,
    'g',
  ),
]

function extractAddresses(text: string): string[] {
  const addresses: string[] = []
  for (const pattern of ADDRESS_PATTERNS) {
    pattern.lastIndex = 0
    const matches = text.matchAll(pattern)
    for (const match of matches) {
      const addr = match[0].trim().replace(/\s+/g, ' ')
      if (addr.length > 15 && addr.length < 120) {
        addresses.push(addr)
      }
    }
  }
  return [...new Set(addresses)]
}

// ── Main function ─────────────────────────────────────────────────────────────

export interface WebsiteContactInfo {
  botProtected: boolean
  phone: string | null
  email: string | null
  address: string | null
}

export async function extractContactFromWebsite(domain: string): Promise<WebsiteContactInfo> {
  const result: WebsiteContactInfo = {
    botProtected: false,
    phone: null,
    email: null,
    address: null,
  }
  const baseUrl = `https://${domain}`

  console.log(`[Website Scraper] Fetching ${baseUrl}...`)

  // Fetch homepage
  const homepage = await fetchPage(baseUrl)
  if (!homepage) {
    console.log(`[Website Scraper] Homepage fetch failed for ${domain}`)
    result.botProtected = true
    return result
  }

  // Priority 1: Extract from Schema.org JSON-LD (most reliable structured data)
  const schemaData = extractSchemaOrg(homepage.html)
  if (schemaData.phone) result.phone = schemaData.phone
  if (schemaData.email) result.email = schemaData.email
  if (schemaData.address) result.address = schemaData.address

  if (schemaData.phone || schemaData.email || schemaData.address) {
    console.log(
      `[Website Scraper] Schema.org: phone=${schemaData.phone}, email=${schemaData.email}, address=${!!schemaData.address}`,
    )
  }

  // Priority 2: Extract from page text via regex (fill gaps)
  const phones = extractPhones(homepage.text)
  const emails = extractEmails(homepage.text)
  const mailtoEmails = extractEmailsFromHtml(homepage.html)
  const addresses = extractAddresses(homepage.text)

  if (!result.phone && phones.length > 0) result.phone = phones[0]
  if (!result.email && emails.length > 0) result.email = emails[0]
  if (!result.email && mailtoEmails.length > 0) result.email = mailtoEmails[0]
  if (!result.address && addresses.length > 0) result.address = addresses[0]

  console.log(
    `[Website Scraper] Homepage: ${phones.length} phones, ${emails.length} emails, ${addresses.length} addresses`,
  )

  // If we still miss info, try to find and fetch contact page
  if (!result.phone || !result.email || !result.address) {
    const contactUrl = findContactPageUrl(homepage.html, baseUrl)
    if (contactUrl) {
      console.log(`[Website Scraper] Fetching contact page: ${contactUrl}`)
      const contactPage = await fetchPage(contactUrl)
      if (contactPage) {
        // Schema.org on contact page too
        const contactSchema = extractSchemaOrg(contactPage.html)
        if (!result.phone && contactSchema.phone) result.phone = contactSchema.phone
        if (!result.email && contactSchema.email) result.email = contactSchema.email
        if (!result.address && contactSchema.address) result.address = contactSchema.address

        if (!result.phone) {
          const cp = extractPhones(contactPage.text)
          if (cp.length > 0) result.phone = cp[0]
        }
        if (!result.email) {
          const ce = extractEmails(contactPage.text)
          if (ce.length > 0) result.email = ce[0]
        }
        if (!result.email) {
          const cme = extractEmailsFromHtml(contactPage.html)
          if (cme.length > 0) result.email = cme[0]
        }
        if (!result.address) {
          const ca = extractAddresses(contactPage.text)
          if (ca.length > 0) result.address = ca[0]
        }
        console.log(
          `[Website Scraper] Contact page: found phone=${!!result.phone}, email=${!!result.email}, address=${!!result.address}`,
        )
      }
    }
  }

  // Also check tel: links in homepage HTML
  if (!result.phone) {
    const telMatch = homepage.html.match(/tel:([+\d\s.-]{8,20})/i)
    if (telMatch) {
      result.phone = telMatch[1].replace(/\s/g, '').replace(/^00/, '+')
    }
  }

  console.log(
    `[Website Scraper] Final result for ${domain}: phone=${result.phone}, email=${result.email}, address=${result.address}`,
  )
  return result
}
