import type { RawArticle } from '../types'

/**
 * Fetch an RSS feed and parse it into RawArticle[].
 * No external XML library — uses regex parsing on the predictable Google News RSS format.
 * Never throws — returns [] on any error.
 */
export async function fetchRssFeed(url: string): Promise<RawArticle[]> {
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; SalesIQ/1.0)',
        Accept: 'application/rss+xml, application/xml, text/xml',
      },
      signal: AbortSignal.timeout(10000),
    })

    if (!res.ok) {
      console.log(`[RSS] HTTP ${res.status} for ${url}`)
      return []
    }

    const xml = await res.text()
    const articles = parseRssXml(xml, url)

    // Warn when a 200 response yields zero parsed items — likely a format we
    // don't understand yet (new feed shape, namespace, encoding).
    if (articles.length === 0 && xml.length > 100) {
      console.warn(
        `[RSS] WARNING: ${url} returned HTTP 200 with ${xml.length} bytes but 0 items parsed — check feed format`,
      )
    }

    // Filter articles older than 7 days
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
    const recent = articles.filter((a) => a.pubDate >= sevenDaysAgo)

    console.log(
      `[RSS] Fetched ${url} → ${articles.length} total, ${recent.length} recent (last 7 days)`,
    )
    return recent
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    console.log(`[RSS] Error fetching ${url}: ${msg}`)
    return []
  }
}

/**
 * Parse RSS XML into RawArticle[] using regex.
 * Works with Google News RSS and standard RSS 2.0 feeds.
 */
function parseRssXml(xml: string, feedUrl: string): RawArticle[] {
  const articles: RawArticle[] = []

  // Extract all <item> blocks
  const itemRegex = /<item>([\s\S]*?)<\/item>/gi
  let itemMatch

  while ((itemMatch = itemRegex.exec(xml)) !== null) {
    const itemXml = itemMatch[1]

    const title = extractTag(itemXml, 'title')
    const link = extractTag(itemXml, 'link')
    const description = extractTag(itemXml, 'description')
    const pubDateStr = extractTag(itemXml, 'pubDate')
    const sourceName = extractSourceName(itemXml) || extractFeedName(feedUrl)

    if (!title) continue

    // Parse date
    let pubDate: Date
    try {
      pubDate = pubDateStr ? new Date(pubDateStr) : new Date()
      if (isNaN(pubDate.getTime())) pubDate = new Date()
    } catch {
      pubDate = new Date()
    }

    // Clean HTML from description
    const snippet = description
      ? description
          .replace(/<[^>]*>/g, '')
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&nbsp;/g, ' ')
          .replace(/\s+/g, ' ')
          .trim()
      : ''

    articles.push({
      title: decodeHtmlEntities(title),
      snippet,
      sourceUrl: link || '',
      pubDate,
      sourceName,
    })
  }

  return articles
}

/**
 * Extract content from an XML tag. Handles CDATA.
 */
function extractTag(xml: string, tag: string): string | null {
  // Try CDATA first
  const cdataRegex = new RegExp(
    `<${tag}[^>]*>\\s*<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>\\s*</${tag}>`,
    'i',
  )
  const cdataMatch = xml.match(cdataRegex)
  if (cdataMatch) return cdataMatch[1].trim()

  // Try regular content
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i')
  const match = xml.match(regex)
  if (match) return match[1].trim()

  // Try self-closing with content after (for <link>)
  if (tag === 'link') {
    const linkRegex = /<link[^>]*>([^<\s]+)/i
    const linkMatch = xml.match(linkRegex)
    if (linkMatch) return linkMatch[1].trim()
  }

  return null
}

/**
 * Extract source name from <source> tag in RSS item.
 */
function extractSourceName(itemXml: string): string | null {
  const sourceRegex = /<source[^>]*>([^<]+)<\/source>/i
  const match = itemXml.match(sourceRegex)
  return match ? match[1].trim() : null
}

/**
 * Derive feed name from URL for fallback.
 */
function extractFeedName(url: string): string {
  if (url.includes('news.google.com')) return 'Google News'
  if (url.includes('startupticker.ch')) return 'Startupticker'
  try {
    return new URL(url).hostname.replace('www.', '')
  } catch {
    return 'Unknown'
  }
}

/**
 * Decode common HTML entities.
 */
function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
}
