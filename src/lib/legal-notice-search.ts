/**
 * Find the company owner/director from the legal notice page.
 * 2 fetches (homepage → legal page) + 2 Haiku calls.
 * Cost: ~$0.002
 */

import Anthropic from '@anthropic-ai/sdk'
import { recordClaudeCall } from '@/lib/usage/record'

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export interface OwnerResult {
  fullName: string
  jobTitle: string
  siret?: string
}

// ── Fetch helper ──────────────────────────────────────────────────────────────

function stripHtmlTags(html: string): string {
  return html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function detectJsRedirect(html: string, baseUrl: string): string | null {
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
  const jsMatch = html.match(/window\.location(?:\.href)?\s*=\s*["']([^"']+)["']/i)
  if (jsMatch) {
    try {
      return new URL(jsMatch[1], baseUrl).href
    } catch {
      /* ignore */
    }
  }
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

const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8,de;q=0.7',
}

async function fetchPageText(url: string): Promise<{ html: string; text: string } | null> {
  try {
    const res = await fetch(url, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(8000),
      redirect: 'follow',
    })
    const html = await res.text()
    if (!res.ok || isBotProtected(html, res.status)) {
      console.log(`[Legal Notice] Bot protection detected for ${url} (HTTP ${res.status})`)
      return null
    }
    const text = stripHtmlTags(html)

    if (text.length < 500) {
      const redirectUrl = detectJsRedirect(html, url)
      if (redirectUrl && redirectUrl !== url) {
        console.log(`[Legal Notice] JS redirect: ${url} → ${redirectUrl}`)
        const res2 = await fetch(redirectUrl, {
          headers: FETCH_HEADERS,
          signal: AbortSignal.timeout(8000),
          redirect: 'follow',
        })
        if (res2.ok) {
          const html2 = await res2.text()
          return { html: html2, text: stripHtmlTags(html2).slice(0, 8000) }
        }
      }
      if (!redirectUrl) {
        for (const suffix of ['/en', '/fr', '/de']) {
          const tryUrl = url.replace(/\/$/, '') + suffix
          try {
            const res3 = await fetch(tryUrl, {
              headers: FETCH_HEADERS,
              signal: AbortSignal.timeout(5000),
              redirect: 'follow',
            })
            if (res3.ok) {
              const html3 = await res3.text()
              const text3 = stripHtmlTags(html3)
              if (text3.length > 500) {
                console.log(`[Legal Notice] Found content at ${tryUrl}`)
                return { html: html3, text: text3.slice(0, 8000) }
              }
            }
          } catch {
            /* try next */
          }
        }
      }
    }

    return { html, text: text.slice(0, 8000) }
  } catch {
    return null
  }
}

// ── Extract navigation links ──────────────────────────────────────────────────

function extractNavLinks(html: string, baseUrl: string): { href: string; text: string }[] {
  const links: { href: string; text: string }[] = []
  const seen = new Set<string>()
  const regex = /<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi
  let match
  while ((match = regex.exec(html)) !== null) {
    const href = match[1]
    const text = match[2].replace(/<[^>]*>/g, '').trim()
    if (
      !href ||
      href.startsWith('#') ||
      href.startsWith('mailto:') ||
      href.startsWith('tel:') ||
      href.startsWith('javascript:')
    )
      continue
    try {
      const url = new URL(href, baseUrl)
      if (url.hostname !== new URL(baseUrl).hostname) continue
      const normalized = url.pathname.toLowerCase()
      if (seen.has(normalized)) continue
      seen.add(normalized)
      links.push({ href: url.href, text: text.slice(0, 100) })
    } catch {
      continue
    }
  }
  return links
}

// ── Main function ─────────────────────────────────────────────────────────────

export async function findOwnerFromLegalNotice(
  domain: string,
  companyName: string,
  workspaceId?: string,
): Promise<OwnerResult | null> {
  const baseUrl = `https://${domain}`
  console.log(`[Legal Notice] Searching ${baseUrl} for owner...`)

  // Step 1: Fetch homepage and extract navigation links
  const homepage = await fetchPageText(baseUrl)
  if (!homepage) {
    console.log(`[Legal Notice] Homepage fetch failed for ${domain}`)
    return null
  }

  const navLinks = extractNavLinks(homepage.html, baseUrl)
  console.log(`[Legal Notice] Found ${navLinks.length} navigation links`)

  if (navLinks.length === 0) return null

  // Step 2: Haiku identifies the legal notice page
  const linksText = navLinks
    .slice(0, 30)
    .map((l, i) => `${i + 1}. ${l.text} → ${l.href}`)
    .join('\n')

  const pickerResponse = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 50,
    system: `Tu reçois une liste de liens d'un site web. Identifie le lien vers les MENTIONS LÉGALES, LEGAL NOTICE, IMPRESSUM, ou CGV/CGU.
Retourne UNIQUEMENT le numéro du lien (ex: "5"). Si aucun lien ne correspond, retourne "0".`,
    messages: [{ role: 'user', content: linksText }],
  })
  if (workspaceId) await recordClaudeCall(workspaceId, 'legal-notice-page-pick', pickerResponse)

  const pickerText = pickerResponse.content
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .filter((b: any) => b.type === 'text')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((b: any) => b.text)
    .join('')
    .trim()

  const num = parseInt(pickerText)
  if (isNaN(num) || num === 0 || num > navLinks.length) {
    console.log(`[Legal Notice] No legal page found (Haiku returned "${pickerText}")`)
    return null
  }

  const legalUrl = navLinks[num - 1].href
  console.log(`[Legal Notice] Haiku chose: ${navLinks[num - 1].text} → ${legalUrl}`)

  // Step 3: Fetch the legal notice page
  const legalPage = await fetchPageText(legalUrl)
  if (!legalPage) {
    console.log(`[Legal Notice] Failed to fetch ${legalUrl}`)
    return null
  }

  console.log(`[Legal Notice] Fetched legal page (${legalPage.text.length} chars)`)

  // Step 4: Haiku extracts the owner
  const extractResponse = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 150,
    system: `Tu extrais les informations du dirigeant depuis une page de mentions légales.
Cherche : gérant, président, directeur de publication, directeur général, représentant légal, chairman, managing director, Geschäftsführer.
Retourne UNIQUEMENT du JSON brut :
{"fullName":"Prénom Nom","jobTitle":"Gérant","siret":"123 456 789 00012"}
Si le SIRET n'est pas trouvé, retourne "siret":"".
Si aucun dirigeant n'est trouvé, retourne {"fullName":"","jobTitle":"","siret":""}`,
    messages: [
      {
        role: 'user',
        content: `Entreprise : ${companyName}\n\nContenu de la page mentions légales :\n${legalPage.text}`,
      },
    ],
  })
  if (workspaceId) await recordClaudeCall(workspaceId, 'legal-notice-extract', extractResponse)

  const extractText = extractResponse.content
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .filter((b: any) => b.type === 'text')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((b: any) => b.text)
    .join('')

  try {
    const cleaned = extractText.replace(/```json\s*/g, '').replace(/```\s*/g, '')
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    if (start === -1 || end === -1) return null

    const parsed = JSON.parse(cleaned.slice(start, end + 1))
    if (!parsed.fullName) return null

    console.log(`[Legal Notice] Found owner: ${parsed.fullName} (${parsed.jobTitle})`)
    return {
      fullName: parsed.fullName,
      jobTitle: parsed.jobTitle || 'Dirigeant',
      siret: parsed.siret || undefined,
    }
  } catch (e) {
    console.error('[Legal Notice] Parse error:', e)
    return null
  }
}
