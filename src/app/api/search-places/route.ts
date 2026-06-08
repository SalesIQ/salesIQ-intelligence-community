import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { LeadSource } from '@prisma/client'
import { requireUser } from '@/lib/auth'
import { logError } from '@/lib/logger'
import { prepareLeadWithGlobalCompany } from '@/lib/global-companies/lead-sync'
import { isPlatformDomain } from '@/lib/global-companies/platform-domains'
import Anthropic from '@anthropic-ai/sdk'
import { recordClaudeCall, recordProviderCall } from '@/lib/usage/record'
import { checkCredits } from '@/lib/credits/guard'
import { consumeCredits } from '@/lib/credits/service'
import { AI_CREDIT_COST } from '@/lib/credits/cost'
import { checkSerperBudget } from '@/lib/serper/guard'

const SERPER_API_KEY = process.env.SERPER_API_KEY || ''

export const maxDuration = 30

interface PlaceResult {
  title: string
  address: string
  phone: string
  website: string
  rating: number | null
  category: string | null
  cid: string
}

/**
 * POST — Search Google Maps via Serper Places.
 * Uses Haiku to parse natural language into keywords + location.
 * Returns structured places results (no AI extraction needed).
 *
 * Body: { query: string }
 * Modes:
 *   - search: parse query + search Serper Places
 *   - import: import selected places into CRM
 */
export async function POST(req: NextRequest) {
  try {
    const { userId, workspaceId } = await requireUser()
    const body = await req.json()
    const { query, mode, places, page, parsedQ, parsedLocation } = body as {
      query?: string
      mode?: 'search' | 'import'
      places?: PlaceResult[]
      page?: number
      parsedQ?: string
      parsedLocation?: string
    }

    // ── Import mode ────────────────────────────────────────────────────────
    if (mode === 'import' && places?.length) {
      const imported: string[] = []
      const duplicates: string[] = []

      for (const place of places) {
        // Check duplicate by name
        const existing = await prisma.lead.findFirst({
          where: { company_name: place.title, workspace_id: workspaceId },
        })
        if (existing) {
          duplicates.push(place.title)
          continue
        }

        // Extract domain from website, scrubbing platform domains (doctolib.fr, etc.)
        let domain: string | null = null
        if (place.website) {
          try {
            const url = new URL(
              place.website.startsWith('http') ? place.website : `https://${place.website}`,
            )
            domain = url.hostname.replace(/^www\./, '')
          } catch {
            domain =
              place.website
                .replace(/^https?:\/\//, '')
                .replace(/^www\./, '')
                .split('/')[0] || null
          }
          if (domain && isPlatformDomain(domain, place.title)) {
            domain = null
          }
        }

        const firmographics = {
          company_name: place.title,
          domain,
          phone: place.phone || null,
          address: place.address || null,
          industry: place.category || null,
        }
        const { global_company_id, seededFields } = await prepareLeadWithGlobalCompany(
          firmographics,
          'GOOGLE_PLACES',
        )
        await prisma.lead.create({
          data: {
            workspace_id: workspaceId,
            ...seededFields,
            ...firmographics,
            global_company_id,
            source: LeadSource.GOOGLE_MAPS,
            status: 'discovered',
            crm_status: 'new',
            owner_id: userId,
          },
        })
        imported.push(place.title)
      }

      return NextResponse.json({
        success: true,
        imported: imported.length,
        duplicates: duplicates.length,
      })
    }

    // ── Search mode ────────────────────────────────────────────────────────
    if (!query?.trim() && !parsedQ) {
      return NextResponse.json({ error: 'Query requise' }, { status: 400 })
    }

    if (!SERPER_API_KEY) {
      return NextResponse.json({ error: 'SERPER_API_KEY non configurée' }, { status: 500 })
    }

    const denied = await checkCredits(workspaceId, 'ai', AI_CREDIT_COST['maps-search'])
    if (denied) return denied

    const serperBlocked = await checkSerperBudget(workspaceId)
    if (serperBlocked) return serperBlocked

    let q: string
    let location: string

    // If parsedQ is provided (pagination), skip the parser
    if (parsedQ) {
      q = parsedQ
      location = parsedLocation || ''
      console.log(`[Places] Page ${page || 1}: q="${q}", location="${location}"`)
    } else {
      // Step 1: Haiku parses natural language into keywords + location
      console.log(`[Places] Haiku parsing: "${query}"`)

      const client = new Anthropic()
      const parserResponse = await client.messages.create({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 100,
        system: `Tu transformes une requête utilisateur en recherche Google Maps.
Extrais le MÉTIER/SECTEUR et la LOCALISATION.
Si l'utilisateur décrit une activité sans utiliser le mot exact du métier, traduis en mot-clé métier.
Exemples :
- "société qui travaille le bois à Lyon" → {"q":"menuiserie charpentier bois","location":"Lyon, France"}
- "plombier à Paris" → {"q":"plombier","location":"Paris, France"}
- "cabinet comptable Genève" → {"q":"cabinet comptable fiduciaire","location":"Genève, Suisse"}
- "restaurants italiens Bordeaux" → {"q":"restaurant italien","location":"Bordeaux, France"}
Retourne UNIQUEMENT du JSON brut.`,
        messages: [{ role: 'user', content: query! }],
      })

      await recordClaudeCall(workspaceId, 'maps-search', parserResponse)

      const parserText = parserResponse.content
        .filter((b) => b.type === 'text')
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((b: any) => b.text)
        .join('')

      q = query!
      location = ''

      try {
        const cleaned = parserText.replace(/```json\s*/g, '').replace(/```\s*/g, '')
        const start = cleaned.indexOf('{')
        const end = cleaned.lastIndexOf('}')
        if (start !== -1 && end !== -1) {
          const parsed = JSON.parse(cleaned.slice(start, end + 1))
          if (parsed.q) q = parsed.q
          if (parsed.location) location = parsed.location
        }
      } catch {
        console.warn('[Places] Failed to parse Haiku response, using raw query')
      }

      console.log(`[Places] Searching: q="${q}", location="${location}"`)
    }

    // Serper Places search (with pagination)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const serperBody: Record<string, any> = {
      q,
      gl: 'fr',
      hl: 'fr',
    }
    if (location) serperBody.location = location
    if (page && page > 1) serperBody.page = page

    const res = await fetch('https://google.serper.dev/places', {
      method: 'POST',
      headers: {
        'X-API-KEY': SERPER_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(serperBody),
      signal: AbortSignal.timeout(10000),
    })

    if (!res.ok) {
      console.error(`[Places] Serper error: ${res.status}`)
      return NextResponse.json({ error: 'Erreur Serper' }, { status: 500 })
    }

    await recordProviderCall(workspaceId, 'serper', 'maps-search', 1)

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const data: any = await res.json()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const results: PlaceResult[] = (data.places || []).map((p: any) => ({
      title: p.title || '',
      address: p.address || '',
      phone: p.phoneNumber || p.phone || '',
      website: p.website || '',
      rating: p.rating || null,
      category: p.category || p.type || null,
      cid: p.cid || p.id || '',
    }))

    console.log(`[Places] Found ${results.length} places`)

    await consumeCredits(workspaceId, 'ai', AI_CREDIT_COST['maps-search'], 'maps-search')

    return NextResponse.json({
      success: true,
      places: results,
      total: results.length,
      parsedQuery: { q, location },
    })
  } catch (error) {
    logError('search-places', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
