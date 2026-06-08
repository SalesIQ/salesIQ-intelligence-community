import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import Anthropic from '@anthropic-ai/sdk'
import { logError } from '@/lib/logger'

export const maxDuration = 30

function isUnsafeUrl(urlStr: string): boolean {
  try {
    const url = new URL(urlStr)
    const hostname = url.hostname.toLowerCase()

    // Block non-HTTPS
    if (url.protocol !== 'https:') return true

    // Block localhost and loopback
    if (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1' ||
      hostname === '0.0.0.0'
    )
      return true

    // Block private/internal IPs
    const parts = hostname.split('.').map(Number)
    if (parts.length === 4 && parts.every((p) => !isNaN(p))) {
      if (parts[0] === 10) return true // 10.x.x.x
      if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true // 172.16-31.x.x
      if (parts[0] === 192 && parts[1] === 168) return true // 192.168.x.x
      if (parts[0] === 169 && parts[1] === 254) return true // 169.254.x.x (AWS metadata)
    }

    // Block internal hostnames
    if (hostname.endsWith('.internal') || hostname.endsWith('.local')) return true

    return false
  } catch {
    return true
  }
}

export async function POST(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { website } = await req.json()
    if (!website?.trim()) {
      return NextResponse.json({ success: false, error: 'URL requise' }, { status: 400 })
    }

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    // Fetch the website HTML directly — no API cost
    let rawContent = ''
    try {
      const url = website.startsWith('http') ? website : `https://${website}`

      if (isUnsafeUrl(url)) {
        return NextResponse.json(
          { success: false, error: 'URL non autorisée. Utilisez une URL HTTPS publique.' },
          { status: 400 },
        )
      }

      const res = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8',
        },
        signal: AbortSignal.timeout(15000),
        redirect: 'follow',
      })
      // Re-validate the final URL after any redirects
      if (isUnsafeUrl(res.url)) {
        return NextResponse.json(
          { success: false, error: 'Redirection vers une URL non autorisée.' },
          { status: 400 },
        )
      }
      if (!res.ok) {
        return NextResponse.json(
          { success: false, error: `Site inaccessible (HTTP ${res.status})` },
          { status: 400 },
        )
      }
      rawContent = await res.text()
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.error('[analyze-website] fetch failed:', msg)
      return NextResponse.json(
        { success: false, error: `Impossible de charger le site web: ${msg}` },
        { status: 400 },
      )
    }

    // Strip and truncate content to minimize token usage
    const truncatedContent = rawContent
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, '')
      .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, '')
      .replace(/<header[^>]*>[\s\S]*?<\/header>/gi, '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 8000)

    console.log('[analyze-website] Chars sent to Haiku:', truncatedContent.length)
    console.log(
      '[analyze-website] Estimated cost: $',
      ((truncatedContent.length / 4) * 0.00000025).toFixed(6),
    )

    if (truncatedContent.length < 50) {
      return NextResponse.json(
        { success: false, error: 'Contenu du site insuffisant' },
        { status: 400 },
      )
    }

    const client = new Anthropic()
    const response = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 800,
      system: `Analyse ce contenu de site web d'entreprise. Retourne UNIQUEMENT du JSON valide :
{
  "company_name": "Nom de l'entreprise",
  "description": "Description simple de ce que fait l'entreprise (3-4 phrases, langage naturel)",
  "value_prop": "Proposition de valeur en 1-2 phrases",
  "prospect_signals": [
    {
      "type": "HIRING",
      "label": "Label court du signal",
      "description": "Pourquoi ce signal est pertinent pour trouver des clients de cette entreprise (1 phrase)"
    }
  ]
}

Pour prospect_signals : génère 3-5 signaux que cette entreprise devrait surveiller chez ses PROSPECTS (pas chez elle-même).
Types disponibles : HIRING, FUNDRAISING, EXPANSION, NEWS.
Exemple : si l'entreprise vend du logiciel RH, un signal pertinent serait HIRING car les entreprises qui recrutent massivement ont besoin de logiciel RH.

Pas de markdown, pas de texte avant ou après le JSON.`,
      messages: [{ role: 'user', content: `Contenu du site ${website} :\n\n${truncatedContent}` }],
    })

    const text = response.content
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((b: any) => b.type === 'text')
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((b: any) => b.text)
      .join('')

    const cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '')
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    if (start === -1 || end === -1) {
      return NextResponse.json({ success: false, error: 'Analyse impossible' }, { status: 500 })
    }

    const parsed = JSON.parse(cleaned.slice(start, end + 1))
    return NextResponse.json({
      success: true,
      company_name: parsed.company_name || null,
      description: parsed.description || null,
      value_prop: parsed.value_prop || null,
      prospect_signals: parsed.prospect_signals || null,
    })
  } catch (error) {
    logError('sender-profile-analyze', error)
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Erreur' },
      { status: 500 },
    )
  }
}
