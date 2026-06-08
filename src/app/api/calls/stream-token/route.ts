import { NextResponse } from 'next/server'
import { requireWorkspaceId } from '@/lib/auth'

export async function GET() {
  try {
    await requireWorkspaceId()

    const apiKey = process.env.ASSEMBLYAI_API_KEY
    if (!apiKey) {
      return NextResponse.json({ error: 'AssemblyAI non configuré' }, { status: 500 })
    }

    // Create a temporary auth token for browser WebSocket connection (v3 API)
    const res = await fetch('https://streaming.assemblyai.com/v3/token?expires_in_seconds=600', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    })

    if (!res.ok) {
      const errorText = await res.text()
      console.error('AssemblyAI token error:', res.status, errorText)
      return NextResponse.json({ error: `Erreur AssemblyAI: ${res.status}` }, { status: 500 })
    }

    const data = await res.json()
    console.log('AssemblyAI token response keys:', Object.keys(data))
    return NextResponse.json({ token: data.token })
  } catch {
    return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })
  }
}
