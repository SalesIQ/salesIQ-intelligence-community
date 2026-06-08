import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceId } from '@/lib/auth'
import { getLinkedInAccountIdExported } from '@/lib/unipile'

export async function GET(req: NextRequest) {
  try {
    await requireWorkspaceId()

    const keywords = req.nextUrl.searchParams.get('keywords')
    if (!keywords) return NextResponse.json({ items: [] })

    const accountId = await getLinkedInAccountIdExported()
    if (!accountId) return NextResponse.json({ items: [] })

    const dsn = process.env.UNIPILE_DSN
    const apiKey = process.env.UNIPILE_API_KEY
    if (!dsn || !apiKey) return NextResponse.json({ items: [] })

    const params = new URLSearchParams({
      account_id: accountId,
      type: 'INDUSTRY',
      keywords,
      limit: '10',
    })

    const res = await fetch(`https://${dsn}/api/v1/linkedin/search/parameters?${params}`, {
      headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
    })

    const data = await res.json()
    return NextResponse.json({ items: data.items || [] })
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    return NextResponse.json({ items: [] })
  }
}
