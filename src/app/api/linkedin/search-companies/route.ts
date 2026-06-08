import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceId } from '@/lib/auth'
import { logError } from '@/lib/logger'

export const maxDuration = 30

// Re-export getLinkedInAccountId logic via a direct Unipile search
export async function POST(req: NextRequest) {
  try {
    await requireWorkspaceId()
    const { keywords, locationIds, industryIds, companySize, hasJobOffers, cursor } =
      await req.json()

    // Use the same centralized function as job search
    const { getLinkedInAccountIdExported } = await import('@/lib/unipile')
    const accountId = await getLinkedInAccountIdExported()

    if (!accountId) {
      return NextResponse.json(
        { error: 'Compte LinkedIn non connecté — configurez-le dans Paramètres → Connexions' },
        { status: 400 },
      )
    }

    const dsn = process.env.UNIPILE_DSN
    const apiKey = process.env.UNIPILE_API_KEY
    if (!dsn || !apiKey) {
      return NextResponse.json({ error: 'Unipile non configuré' }, { status: 400 })
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const body: Record<string, any> = { api: 'classic', category: 'companies' }
    if (keywords) body.keywords = keywords
    if (locationIds?.length > 0) body.location = locationIds.map(String)
    if (hasJobOffers) body.has_job_offers = true
    if (industryIds?.length > 0) body.industry = industryIds.map(String)

    // Map company size letter codes to headcount ranges
    const sizeMap: Record<string, { min: number; max: number }> = {
      B: { min: 1, max: 10 },
      C: { min: 11, max: 50 },
      D: { min: 51, max: 200 },
      E: { min: 201, max: 500 },
      F: { min: 501, max: 1000 },
      G: { min: 1001, max: 5000 },
    }
    if (companySize && sizeMap[companySize]) body.headcount = [sizeMap[companySize]]
    if (cursor) body.cursor = cursor

    console.log('[Company Search] accountId:', accountId, 'body:', JSON.stringify(body))

    const res = await fetch(`https://${dsn}/api/v1/linkedin/search?account_id=${accountId}`, {
      method: 'POST',
      headers: {
        'X-API-KEY': apiKey,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    })

    const data = await res.json()

    if (!res.ok) {
      const detail = data.detail || data.message || JSON.stringify(data)
      console.error('[Company Search] Unipile error:', detail)
      return NextResponse.json({ error: `Erreur LinkedIn: ${detail}` }, { status: res.status })
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const companies = (data.items || []).map((c: any) => ({
      id: c.id,
      name: c.name || '',
      description: c.summary || null,
      industry: c.industry || null,
      location: c.location || null,
      linkedinUrl: c.profile_url || null,
      followersCount: c.followers_count || null,
      jobOffersCount: c.job_offers_count || 0,
      hasJobOffers: (c.job_offers_count || 0) > 0,
    }))

    return NextResponse.json({
      companies,
      total: data.paging?.total_count || companies.length,
      cursor: data.cursor || null,
    })
  } catch (error) {
    logError('linkedin-search-companies', error)
    return NextResponse.json({ error: 'Erreur lors de la recherche LinkedIn' }, { status: 500 })
  }
}
