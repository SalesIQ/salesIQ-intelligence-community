// ============================================
// BOAMP tender fetcher
// Uses the official DILA open data feed:
// https://echanges.dila.gouv.fr/OPENDATA/BOAMP/YYYY/MM/DD/<id>.xml
//
// Each file is a single eForms UBL XML contract notice.
// We extract the essentials via regex — full UBL parsing would be overkill for V1.
// ============================================

import type { FetcherResult, NormalizedTender } from './types'

const BOAMP_BASE = 'https://echanges.dila.gouv.fr/OPENDATA/BOAMP'
const MAX_FILES_PER_DAY = 500 // safety cap; BOAMP publishes ~300-500 notices/day

/**
 * Fetch all BOAMP tenders published on or after `since` (day precision).
 * Iterates through the daily directories and fetches each XML file.
 */
export async function fetchBoampTenders(since: Date): Promise<FetcherResult> {
  const result: FetcherResult = {
    source: 'BOAMP',
    fetched: 0,
    errors: 0,
    tenders: [],
  }

  const daysToFetch = getDaysSince(since)
  console.log(`[boamp] Fetching ${daysToFetch.length} day(s) of tenders`)

  for (const day of daysToFetch) {
    try {
      const files = await listDailyFiles(day)
      const limited = files.slice(0, MAX_FILES_PER_DAY)

      console.log(`[boamp] ${day.toISOString().slice(0, 10)}: ${limited.length} files`)

      for (const fileName of limited) {
        try {
          const xmlUrl = `${BOAMP_BASE}/${day.getUTCFullYear()}/${pad(day.getUTCMonth() + 1)}/${pad(day.getUTCDate())}/${fileName}`
          // The file name (e.g. "25-77747.xml") IS the idweb used in the public URL.
          const idweb = fileName.replace(/\.xml$/i, '')
          const normalized = await fetchAndParseBoampFile(xmlUrl, day, idweb)
          if (normalized) {
            result.tenders.push(normalized)
            result.fetched++
          }
        } catch (err) {
          result.errors++
          console.error(`[boamp] File error ${fileName}:`, err instanceof Error ? err.message : err)
        }

        // Tiny pause to stay polite with the DILA server
        await new Promise((r) => setTimeout(r, 50))
      }
    } catch (err) {
      result.errors++
      console.error(
        `[boamp] Day error ${day.toISOString().slice(0, 10)}:`,
        err instanceof Error ? err.message : err,
      )
    }
  }

  return result
}

// ── Directory listing ─────────────────────────────────────────────────────────

/**
 * List .xml files in the BOAMP daily directory.
 * The DILA server serves a standard Apache mod_autoindex HTML listing.
 */
async function listDailyFiles(day: Date): Promise<string[]> {
  const url = `${BOAMP_BASE}/${day.getUTCFullYear()}/${pad(day.getUTCMonth() + 1)}/${pad(day.getUTCDate())}/`
  const res = await fetch(url, {
    headers: { Accept: 'text/html', 'User-Agent': 'SalesIQ/1.0' },
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) return []
  const html = await res.text()
  // Apache listing: <a href="26-35197.xml">26-35197.xml</a>
  const matches = [...html.matchAll(/href="([^"]+\.xml)"/gi)]
  return matches.map((m) => m[1]).filter((f) => !f.startsWith('/'))
}

// ── Parsing ──────────────────────────────────────────────────────────────────

async function fetchAndParseBoampFile(
  url: string,
  day: Date,
  idweb: string,
): Promise<NormalizedTender | null> {
  const res = await fetch(url, {
    headers: { Accept: 'application/xml', 'User-Agent': 'SalesIQ/1.0' },
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) return null
  const xml = await res.text()
  return parseBoampXml(xml, idweb, day)
}

/**
 * Extract the essential fields from a BOAMP eForms XML.
 * We use regex (not a full XML parser) because the format is stable and we
 * only need a handful of fields. If it breaks on a weird notice, we skip and log.
 */
export function parseBoampXml(
  xml: string,
  idweb: string,
  fallbackDate: Date,
): NormalizedTender | null {
  // notice-id for externalId (stable UUID assigned by DILA)
  const noticeId = extractFirst(xml, /<cbc:ID schemeName="notice-id">([^<]+)<\/cbc:ID>/)
  if (!noticeId) return null

  // Title: first <cbc:Name languageID="FRA"> inside <cac:ProcurementProject>
  // We grab the first Name inside ProcurementProject for robustness.
  const projectBlock = extractFirst(
    xml,
    /<cac:ProcurementProject>([\s\S]*?)<\/cac:ProcurementProject>/,
  )
  const title =
    (projectBlock && extractFirst(projectBlock, /<cbc:Name[^>]*>([^<]+)<\/cbc:Name>/)) ||
    extractFirst(xml, /<cbc:Name[^>]*>([^<]+)<\/cbc:Name>/)
  if (!title) return null

  const description =
    (projectBlock &&
      extractFirst(projectBlock, /<cbc:Description[^>]*>([^<]+)<\/cbc:Description>/)) ||
    null

  // Buyer = first Organization/Company/PartyName/Name
  const buyerName =
    extractFirst(
      xml,
      /<efac:Organization>[\s\S]*?<cac:PartyName>\s*<cbc:Name[^>]*>([^<]+)<\/cbc:Name>/,
    ) || 'Organisation inconnue'

  // Country from first Organization PostalAddress (fallback FR)
  const buyerCountry =
    extractFirst(
      xml,
      /<cac:PostalAddress>[\s\S]*?<cac:Country>\s*<cbc:IdentificationCode[^>]*>([A-Z]{2})<\/cbc:IdentificationCode>/,
    ) || 'FR'

  // Region from NUTS code (first occurrence)
  const nutsCode = extractFirst(
    xml,
    /<cbc:CountrySubentityCode[^>]*>([A-Z0-9]+)<\/cbc:CountrySubentityCode>/,
  )
  const buyerRegion = nutsCode

  // CPV codes — all ItemClassificationCode with listName="cpv"
  const cpvMatches = [
    ...xml.matchAll(
      /<cbc:ItemClassificationCode\s+listName="cpv"[^>]*>([0-9]+)<\/cbc:ItemClassificationCode>/g,
    ),
  ]
  const cpvCodes = [...new Set(cpvMatches.map((m) => m[1]))]

  // Estimated budget (optional)
  const amountMatch = xml.match(
    /<cbc:EstimatedOverallContractAmount[^>]*currencyID="([A-Z]{3})"[^>]*>([\d.]+)<\/cbc:EstimatedOverallContractAmount>/,
  )
  const budget = amountMatch ? parseFloat(amountMatch[2]) : null
  const currency = amountMatch ? amountMatch[1] : 'EUR'

  // Publication date (IssueDate)
  const issueDateRaw = extractFirst(xml, /<cbc:IssueDate>([^<]+)<\/cbc:IssueDate>/)
  const publishedAt = issueDateRaw ? parseLooseDate(issueDateRaw) : fallbackDate

  // Deadline: first EndDate inside a TenderSubmissionDeadlinePeriod, or any EndDate as fallback
  const deadlineRaw =
    extractFirst(
      xml,
      /<cac:TenderSubmissionDeadlinePeriod>[\s\S]*?<cbc:EndDate>([^<]+)<\/cbc:EndDate>/,
    ) || extractFirst(xml, /<cbc:EndDate>([^<]+)<\/cbc:EndDate>/)
  const deadline = deadlineRaw ? parseLooseDate(deadlineRaw) : null

  // ── Contact info (from Organization blocks) ──
  // Parse all organizations with their IDs
  const orgs: Record<
    string,
    {
      name: string
      phone: string | null
      email: string | null
      street: string | null
      city: string | null
      postalCode: string | null
    }
  > = {}
  for (const m of xml.matchAll(/<efac:Organization>([\s\S]*?)<\/efac:Organization>/g)) {
    const block = m[1]
    const orgId = extractFirst(block, /<cbc:ID schemeName="organization">([^<]+)<\/cbc:ID>/)
    const orgName = extractFirst(block, /<cac:PartyName>\s*<cbc:Name[^>]*>([^<]+)<\/cbc:Name>/)
    if (orgId && orgName) {
      orgs[orgId] = {
        name: decodeEntities(orgName),
        phone: extractFirst(block, /<cbc:Telephone>([^<]+)<\/cbc:Telephone>/),
        email: extractFirst(block, /<cbc:ElectronicMail>([^<]+)<\/cbc:ElectronicMail>/),
        street: extractFirst(block, /<cbc:StreetName>([^<]+)<\/cbc:StreetName>/),
        city: extractFirst(block, /<cbc:CityName>([^<]+)<\/cbc:CityName>/),
        postalCode: extractFirst(block, /<cbc:PostalZone>([^<]+)<\/cbc:PostalZone>/),
      }
    }
  }

  // Contact = the buyer org (usually the second org, or the one with the most contact info)
  const buyerOrg = Object.values(orgs).find((o) => o.email || o.phone) || null
  const contactName = null // BOAMP doesn't have a named contact person
  const contactEmail = buyerOrg?.email || null
  const contactPhone = buyerOrg?.phone || null

  // ── Award vendors (from TenderingParty → ORG references) ──
  const winnerOrgIds: string[] = []
  // Find TenderingParty blocks that reference winning orgs (second occurrence onwards)
  const tenderingParties = [
    ...xml.matchAll(/<efac:TenderingParty>([\s\S]*?)<\/efac:TenderingParty>/g),
  ]
  for (const tp of tenderingParties) {
    const tendererIds = [
      ...tp[1].matchAll(
        /<efac:Tenderer>[\s\S]*?<cbc:ID schemeName="organization">([^<]+)<\/cbc:ID>/g,
      ),
    ]
    for (const t of tendererIds) {
      if (!winnerOrgIds.includes(t[1])) winnerOrgIds.push(t[1])
    }
  }

  let awardVendors:
    | {
        name: string
        street: string | null
        city: string | null
        postalCode: string | null
        canton: string | null
        country: string | null
        price: number | null
        currency: string | null
      }[]
    | null = null
  if (winnerOrgIds.length > 0) {
    awardVendors = winnerOrgIds
      .map((id) => orgs[id])
      .filter(Boolean)
      .map((o) => ({
        name: o.name,
        street: o.street,
        city: o.city,
        postalCode: o.postalCode,
        canton: null,
        country: buyerCountry,
        price: null, // BOAMP doesn't expose award price in the same way
        currency: null,
      }))
    if (awardVendors.length === 0) awardVendors = null
  }

  // Contract issue date as award date
  const contractDateRaw = extractFirst(
    xml,
    /<efac:SettledContract>[\s\S]*?<cbc:IssueDate>([^<]+)<\/cbc:IssueDate>/,
  )
  const awardDate = contractDateRaw ? parseLooseDate(contractDateRaw) : null

  // Detect if this is an award notice
  const isAward = awardVendors !== null || contractDateRaw !== null
  const status = isAward ? ('AWARDED' as const) : ('OPEN' as const)

  // Build human-readable URL using the BOAMP idweb (file name without .xml).
  const publicUrl = `https://www.boamp.fr/pages/avis/?q=idweb:"${idweb}"`

  return {
    externalId: noticeId,
    source: 'BOAMP',
    title: decodeEntities(title).slice(0, 500),
    description: description ? decodeEntities(description).slice(0, 5000) : null,
    sourceUrl: publicUrl,
    buyerName: decodeEntities(buyerName).slice(0, 255),
    buyerCountry,
    buyerRegion,
    buyerType: null,
    cpvCodes,
    categoryLabel: null,
    budgetMin: budget,
    budgetMax: budget,
    currency,
    publishedAt,
    deadline,
    contactName,
    contactEmail,
    contactPhone,
    awardDate: awardDate && !isNaN(awardDate.getTime()) ? awardDate : null,
    awardVendors,
    numberOfBids: null, // not available in BOAMP eForms XML
    language: 'fr',
    status,
    rawData: { noticeId, idweb, title, buyerName, cpvCodes, nutsCode },
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function extractFirst(source: string, regex: RegExp): string | null {
  const m = source.match(regex)
  return m ? m[1].trim() : null
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function decodeEntities(s: string): string {
  return (
    s
      // Numeric character references first (&#NNN; or &#xHHHH;) — BOAMP and
      // other publishers do emit these for accented Latin characters.
      .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(parseInt(dec, 10)))
      // Then the handful of named entities that show up in UBL.
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/\s+/g, ' ')
      .trim()
  )
}

/**
 * Parse BOAMP dates which are typically ISO with timezone offset like
 * "2026-04-07+02:00" (no time component).
 */
function parseLooseDate(raw: string): Date {
  const cleaned = raw.trim()
  // If no time component, inject T00:00:00 before the timezone offset
  const withTime = /^\d{4}-\d{2}-\d{2}[+-]/.test(cleaned)
    ? cleaned.replace(/^(\d{4}-\d{2}-\d{2})([+-])/, '$1T00:00:00$2')
    : cleaned
  const d = new Date(withTime)
  return isNaN(d.getTime()) ? new Date() : d
}

/**
 * Return an array of Date objects (at UTC 00:00) for each day from `since`
 * (inclusive) up to today (inclusive), capped at 7 days to avoid runaway fetches.
 */
function getDaysSince(since: Date): Date[] {
  const days: Date[] = []
  const today = new Date()
  today.setUTCHours(0, 0, 0, 0)

  const cursor = new Date(since)
  cursor.setUTCHours(0, 0, 0, 0)

  // Safety: limit to 7 days max. First run will bootstrap from the last 2 days only.
  const maxDays = 7
  let count = 0

  while (cursor <= today && count < maxDays) {
    days.push(new Date(cursor))
    cursor.setUTCDate(cursor.getUTCDate() + 1)
    count++
  }

  return days.length > 0 ? days : [today]
}
