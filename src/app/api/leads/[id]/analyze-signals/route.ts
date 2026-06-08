import { NextRequest, NextResponse } from 'next/server'
import { logError } from '@/lib/logger'

export const maxDuration = 60

// analyze-signals now delegates to generate-summary which does both in one call
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params

    // Call generate-summary which now returns summary + signals in one API call
    const baseUrl = req.nextUrl.origin
    const res = await fetch(`${baseUrl}/api/leads/${id}/generate-summary`, {
      method: 'POST',
      headers: { cookie: req.headers.get('cookie') || '' },
    })

    const data = await res.json()

    if (data.success) {
      return NextResponse.json({
        success: true,
        signals: [],
        count: data.signalsCount || 0,
      })
    }

    return NextResponse.json(data, { status: res.status })
  } catch (error) {
    logError('analyze-signals', error)
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
