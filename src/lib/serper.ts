/**
 * Serper.dev API client — Google Search, News, and Places.
 * ~$0.001 per search call.
 */

import { recordProviderCall } from '@/lib/usage/record'

const SERPER_API_KEY = process.env.SERPER_API_KEY || ''

export interface SerperResult {
  title: string
  link: string
  snippet: string
  date?: string
  // Places-specific fields
  address?: string
  phone?: string
  website?: string
  rating?: number
  category?: string
  type?: 'search' | 'news' | 'places'
}

export interface SearchPair {
  query: string
  type: 'search' | 'news' | 'places'
}

export interface SerperMultiResponse {
  results: SerperResult[]
  totalResults: number
  callsMade: number
}

/**
 * Execute multiple Serper searches in parallel (max 3 pairs).
 * Each pair = 1 query + 1 type = $0.001.
 */
export async function serperMultiSearch(
  pairs: SearchPair[],
  options?: {
    country?: string
    language?: string
    location?: string
    workspaceId?: string
    operation?: string
  },
): Promise<SerperMultiResponse> {
  if (!SERPER_API_KEY) {
    console.warn('[Serper] No API key configured (SERPER_API_KEY)')
    return { results: [], totalResults: 0, callsMade: 0 }
  }

  // Cap at 3 pairs
  const limitedPairs = pairs.slice(0, 3)
  const gl = options?.country || 'fr'
  const hl = options?.language || 'fr'

  console.log(
    `[Serper] Launching ${limitedPairs.length} searches: ${limitedPairs.map((p) => `${p.type}:"${p.query}"`).join(', ')}`,
  )

  // Run all searches in parallel
  const responses = await Promise.all(
    limitedPairs.map((pair) =>
      serperCall(pair.query, pair.type, { gl, hl, num: 20, location: options?.location }).then(
        (data) => ({ data, type: pair.type }),
      ),
    ),
  )

  // Flatten all results
  const allResults: SerperResult[] = []

  for (const { data, type } of responses) {
    if (!data) continue

    if (type === 'search') {
      for (const r of data.organic || []) {
        allResults.push({
          title: r.title || '',
          link: r.link || '',
          snippet: r.snippet || '',
          type: 'search',
        })
      }
    } else if (type === 'news') {
      for (const r of data.news || []) {
        allResults.push({
          title: r.title || '',
          link: r.link || '',
          snippet: r.snippet || '',
          date: r.date || '',
          type: 'news',
        })
      }
    } else if (type === 'places') {
      for (const r of data.places || []) {
        allResults.push({
          title: r.title || '',
          link: r.website || '',
          snippet: r.address || '',
          address: r.address || '',
          phone: r.phoneNumber || r.phone || '',
          website: r.website || '',
          rating: r.rating || undefined,
          category: r.category || r.type || undefined,
          type: 'places',
        })
      }
    }
  }

  console.log(`[Serper] Total: ${allResults.length} results from ${limitedPairs.length} calls`)

  if (options?.workspaceId && limitedPairs.length > 0) {
    await recordProviderCall(
      options.workspaceId,
      'serper',
      options.operation || 'web-search',
      limitedPairs.length,
    )
  }

  return {
    results: allResults,
    totalResults: allResults.length,
    callsMade: limitedPairs.length,
  }
}

async function serperCall(
  query: string,
  type: 'search' | 'news' | 'places',
  options: { gl: string; hl: string; num: number; location?: string },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<any> {
  try {
    const endpoints: Record<string, string> = {
      search: 'https://google.serper.dev/search',
      news: 'https://google.serper.dev/news',
      places: 'https://google.serper.dev/places',
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const body: Record<string, any> = {
      q: query,
      gl: options.gl,
      hl: options.hl,
    }
    // Places doesn't support num the same way
    if (type !== 'places') body.num = options.num
    if (options.location) body.location = options.location

    const res = await fetch(endpoints[type], {
      method: 'POST',
      headers: {
        'X-API-KEY': SERPER_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    })

    if (!res.ok) {
      console.error(`[Serper] ${type} error: HTTP ${res.status}`)
      return null
    }

    return await res.json()
  } catch (e) {
    console.error(`[Serper] ${type} failed:`, e instanceof Error ? e.message : e)
    return null
  }
}

/**
 * Format Serper results as compact text for Claude input.
 * Groups by type. Truncates to maxChars.
 */
export function formatSerperForClaude(data: SerperMultiResponse, maxChars: number = 15000): string {
  let text = ''

  const searchResults = data.results.filter((r) => r.type === 'search')
  const newsResults = data.results.filter((r) => r.type === 'news')
  const placesResults = data.results.filter((r) => r.type === 'places')

  if (searchResults.length > 0) {
    text += '=== RÉSULTATS GOOGLE ===\n'
    for (const r of searchResults) {
      text += `- ${r.title}: ${r.snippet}\n`
    }
    text += '\n'
  }

  if (newsResults.length > 0) {
    text += '=== ACTUALITÉS GOOGLE NEWS ===\n'
    for (const r of newsResults) {
      text += `- ${r.title}${r.date ? ` (${r.date})` : ''}: ${r.snippet}\n`
    }
    text += '\n'
  }

  if (placesResults.length > 0) {
    text += '=== FICHES GOOGLE (entreprises locales) ===\n'
    for (const r of placesResults) {
      const parts = [r.title]
      if (r.phone) parts.push(`tel: ${r.phone}`)
      if (r.address) parts.push(r.address)
      if (r.website) parts.push(r.website)
      text += `- ${parts.join(' | ')}\n`
    }
  }

  return text.slice(0, maxChars)
}
