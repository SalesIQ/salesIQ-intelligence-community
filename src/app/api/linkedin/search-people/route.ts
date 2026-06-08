import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { hasSalesNavigator } from '@/lib/unipile'
import { logError } from '@/lib/logger'
import { cleanLinkedInName } from '@/lib/clean-linkedin-name'

export const maxDuration = 30

export async function POST(req: NextRequest) {
  try {
    const { userId } = await requireUser()
    const { jobTitle, locationIds, industryIds, cursor } = await req.json()

    const { getLinkedInAccountIdExported } = await import('@/lib/unipile')
    const accountId = await getLinkedInAccountIdExported(userId)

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

    // Auto-detect Sales Navigator
    const hasSalesNav = await hasSalesNavigator(userId)
    const apiMode = hasSalesNav ? 'sales_navigator' : 'classic'

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const body: Record<string, any> = { api: apiMode, category: 'people' }
    if (jobTitle) body.keywords = jobTitle
    if (locationIds?.length > 0) body.location = locationIds.map(String)
    if (industryIds?.length > 0) body.industry = industryIds.map(String)
    if (cursor) body.cursor = cursor

    console.log(`[People Search] mode: ${apiMode}, body:`, JSON.stringify(body))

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
      console.error('[People Search] Unipile error:', detail)
      return NextResponse.json({ error: `Erreur LinkedIn: ${detail}` }, { status: res.status })
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const people = (data.items || []).map((p: any) => {
      const profileUrl =
        p.public_profile_url ||
        (p.public_identifier ? `https://www.linkedin.com/in/${p.public_identifier}` : null)
      const pos = p.current_positions?.[0]

      return {
        id: p.id || p.public_identifier || profileUrl || '',
        name: cleanLinkedInName(
          p.name || [p.first_name, p.last_name].filter(Boolean).join(' ') || '',
        ),
        firstName: p.first_name ? cleanLinkedInName(p.first_name) : null,
        lastName: p.last_name ? cleanLinkedInName(p.last_name) : null,
        headline: p.headline || null,
        location: p.location || null,
        linkedinUrl: profileUrl ? profileUrl.split('?')[0] : null,
        publicIdentifier: p.public_identifier || null,
        // Rich data (Sales Navigator only — null for classic)
        companyName: pos?.company || null,
        companyId: pos?.company_id || null,
        companyLinkedinUrl: pos?.company_url || null,
        companyDescription: pos?.company_description || null,
        companyLocation: pos?.location || null,
        companyIndustry: Array.isArray(pos?.industry) ? pos.industry[0] : pos?.industry || null,
        jobTitle: pos?.role || null,
      }
    })

    return NextResponse.json({
      people,
      total: data.paging?.total_count || people.length,
      cursor: data.cursor || null,
      hasSalesNav,
    })
  } catch (error) {
    logError('linkedin-search-people', error)
    return NextResponse.json({ error: 'Erreur lors de la recherche LinkedIn' }, { status: 500 })
  }
}
