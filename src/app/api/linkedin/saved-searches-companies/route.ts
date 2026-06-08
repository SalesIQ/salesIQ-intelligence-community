import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { getLinkedInAccountIdExported } from '@/lib/unipile'
import { logError } from '@/lib/logger'

/**
 * GET — List user's Sales Navigator saved searches for companies.
 */
export async function GET() {
  try {
    const { userId } = await requireUser()

    const accountId = await getLinkedInAccountIdExported(userId)
    if (!accountId) {
      return NextResponse.json({ items: [], error: 'LinkedIn non connecté' })
    }

    const dsn = process.env.UNIPILE_DSN
    const apiKey = process.env.UNIPILE_API_KEY
    if (!dsn || !apiKey) {
      return NextResponse.json({ items: [] })
    }

    const params = new URLSearchParams({
      account_id: accountId,
      type: 'SAVED_SEARCHES',
    })

    const res = await fetch(`https://${dsn}/api/v1/linkedin/search/parameters?${params}`, {
      headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
    })

    if (!res.ok) {
      console.error(`[saved-searches-companies] Unipile error: ${res.status}`)
      return NextResponse.json({ items: [] })
    }

    const data = await res.json()

    const companySearches = (data.items || []).filter(
      (item: any) => item.additional_data?.category === 'companies',
    )
    return NextResponse.json({ items: companySearches })
  } catch (error) {
    logError('saved-searches-companies', error)
    return NextResponse.json({ items: [] })
  }
}
