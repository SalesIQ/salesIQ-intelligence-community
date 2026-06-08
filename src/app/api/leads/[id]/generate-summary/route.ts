import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { SignalType } from '@prisma/client'
import Anthropic from '@anthropic-ai/sdk'
import { serperMultiSearch, formatSerperForClaude } from '@/lib/serper'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'
import { getFirmographics } from '@/lib/global-companies/read-helpers'
import { logLeadActivity } from '@/lib/lead-activity'
import { recordClaudeCall } from '@/lib/usage/record'
import { checkCredits } from '@/lib/credits/guard'
import { consumeCredits } from '@/lib/credits/service'
import { AI_CREDIT_COST } from '@/lib/credits/cost'
import { checkSerperBudget } from '@/lib/serper/guard'

export const maxDuration = 60

// Strip HTML helper
function stripHtml(html: string): string {
  return html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, '')
    .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// Fetch website content (reuses bot protection detection)
async function fetchWebsiteText(domain: string): Promise<string> {
  try {
    const res = await fetch(`https://${domain}`, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(8000),
      redirect: 'follow',
    })
    if (!res.ok) return ''
    const html = await res.text()
    if (
      html.includes('Security Checkpoint') ||
      html.includes('Vercel Security') ||
      html.includes('cf-browser-verification')
    )
      return ''
    const text = stripHtml(html)
    return text.slice(0, 4000) // ~1000 tokens
  } catch {
    return ''
  }
}

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const lead = await prisma.lead.findUnique({ where: { id }, include: { global_company: true } })
    if (!lead)
      return NextResponse.json({ success: false, error: 'Lead introuvable' }, { status: 404 })

    const firm = getFirmographics(lead)
    const workspaceId = await requireWorkspaceId()

    const denied = await checkCredits(workspaceId, 'ai', AI_CREDIT_COST['lead-analysis'])
    if (denied) return denied

    const serperBlocked = await checkSerperBudget(workspaceId)
    if (serperBlocked) return serperBlocked

    const profile = await prisma.workspaceProfile.findFirst({
      where: { workspace_id: workspaceId },
    })

    const client = new Anthropic()

    // ── Step 1 + 2 in parallel: Serper search + website fetch ────────────

    const [serperData, websiteText] = await Promise.all([
      serperMultiSearch(
        [
          { query: firm.company_name, type: 'news' },
          { query: firm.company_name, type: 'search' },
        ],
        {
          country: (firm.country || '').toLowerCase().includes('suisse') ? 'ch' : 'fr',
          language: 'fr',
          workspaceId,
          operation: 'lead-summary',
        },
      ),
      firm.domain ? fetchWebsiteText(firm.domain) : Promise.resolve(''),
    ])

    // Format: 10 news + 5 search
    const newsResults = serperData.results.filter((r) => r.type === 'news').slice(0, 10)
    const searchResults = serperData.results.filter((r) => r.type === 'search').slice(0, 5)
    const limitedData = {
      ...serperData,
      results: [...newsResults, ...searchResults],
      totalResults: newsResults.length + searchResults.length,
    }
    const serperText = formatSerperForClaude(limitedData)

    console.log(
      `[generate-summary] Serper: ${newsResults.length} news + ${searchResults.length} search. Website: ${websiteText.length} chars`,
    )

    // ── Step 3: Haiku extraction (résumé + signaux) ──────────────────────

    let inputForHaiku = `Entreprise : ${firm.company_name}\nDomaine : ${firm.domain || 'inconnu'}\nSecteur : ${firm.industry || 'inconnu'}\nPays : ${firm.country || 'inconnu'}\n\n`

    if (websiteText) {
      inputForHaiku += `=== SITE WEB DE L'ENTREPRISE ===\n${websiteText}\n\n`
    }

    if (serperText) {
      inputForHaiku += serperText
    }

    if (!websiteText && !serperText) {
      inputForHaiku += 'Aucune donnée trouvée. Base-toi sur tes connaissances si possible.'
    }

    const haikuResponse = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 800,
      system: `Tu es un assistant de vente B2B. Analyse les informations fournies sur une entreprise.

Fournis :
1. Un résumé concis (2-3 phrases) de ce que fait l'entreprise
2. Une raison concrète de les contacter basée sur leur activité récente
3. Les signaux business récents détectés

N'INVENTE JAMAIS de signaux. Un signal doit être un ÉVÉNEMENT RÉCENT VÉRIFIABLE mentionné explicitement dans les résultats. Si aucun signal n'est trouvé, retourne "signals": [].

Retourne UNIQUEMENT du JSON brut :
{"summary":"résumé...","reason":"raison de contacter...","signals":[{"type":"FUNDRAISING","title":"max 10 mots","description":"max 10 mots","source_url":"url"}]}
Maximum 5 signaux. Types : FUNDRAISING, HIRING, EXPANSION, NEWS.`,
      messages: [{ role: 'user', content: inputForHaiku }],
    })
    await recordClaudeCall(workspaceId, 'lead-summary', haikuResponse)

    const haikuText = haikuResponse.content
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((b: any) => b.type === 'text')
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((b: any) => b.text)
      .join('')

    const haikuCleaned = haikuText.replace(/```json\s*/g, '').replace(/```\s*/g, '')
    const haikuStart = haikuCleaned.indexOf('{')
    const haikuEnd = haikuCleaned.lastIndexOf('}')
    if (haikuStart === -1 || haikuEnd === -1) {
      return NextResponse.json({ success: false, error: 'Réponse IA invalide' }, { status: 500 })
    }

    const haikuParsed = JSON.parse(haikuCleaned.slice(haikuStart, haikuEnd + 1))
    console.log(
      `[generate-summary] Haiku: summary=${!!haikuParsed.summary}, signals=${haikuParsed.signals?.length || 0}`,
    )

    // ── Step 4: Sonnet scoring (ICP + Timing) ────────────────────────────

    const icpContext =
      profile?.description || profile?.value_prop
        ? `Profil de l'utilisateur :
${profile.company_name ? `Entreprise : ${profile.company_name}` : ''}
${profile.description ? `Description : ${profile.description}` : ''}
${profile.value_prop ? `Proposition de valeur : ${profile.value_prop}` : ''}`
        : 'Score selon un profil client B2B générique.'

    const scoringInput = `${icpContext}

Entreprise analysée : ${firm.company_name} (${firm.industry || 'N/A'}, ${firm.country || 'N/A'})
Résumé : ${haikuParsed.summary || 'Pas de résumé'}
Signaux : ${haikuParsed.signals?.map((s: { type: string; title: string }) => `${s.type}: ${s.title}`).join(', ') || 'Aucun signal'}

Score cette entreprise :
- icp_score (0-100) : compatibilité avec le profil client. Différencie fortement.
- timing_score (0-100) : urgence de contacter. Pas de signal = 20-30. Signal récent = 70-95.`

    const sonnetResponse = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 100,
      system: 'Retourne UNIQUEMENT du JSON brut : {"icp_score":72,"timing_score":55}',
      messages: [{ role: 'user', content: scoringInput }],
    })
    await recordClaudeCall(workspaceId, 'lead-scoring', sonnetResponse)

    const sonnetText = sonnetResponse.content
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((b: any) => b.type === 'text')
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((b: any) => b.text)
      .join('')

    let icpScore = 50
    let timingScore = 30
    try {
      const scoreCleaned = sonnetText.replace(/```json\s*/g, '').replace(/```\s*/g, '')
      const scoreStart = scoreCleaned.indexOf('{')
      const scoreEnd = scoreCleaned.lastIndexOf('}')
      if (scoreStart !== -1 && scoreEnd !== -1) {
        const scores = JSON.parse(scoreCleaned.slice(scoreStart, scoreEnd + 1))
        icpScore = Math.min(100, Math.max(0, Number(scores.icp_score) || 50))
        timingScore = Math.min(100, Math.max(0, Number(scores.timing_score) || 30))
      }
    } catch {
      console.warn('[generate-summary] Failed to parse Sonnet scores')
    }

    console.log(`[generate-summary] Sonnet scores: ICP=${icpScore}, Timing=${timingScore}`)

    // ── Save to DB ──────────────────────────────────────────────────────

    await prisma.lead.update({
      where: { id },
      data: {
        ai_summary: haikuParsed.summary || null,
        ai_reason: haikuParsed.reason || null,
        icp_score: icpScore,
        timing_score: timingScore,
        has_ai_summary: true,
        has_signals: true,
        has_icp_score: true,
        is_analyzed: true,
        last_scored_at: new Date(),
      },
    })

    const validTypes = ['FUNDRAISING', 'HIRING', 'EXPANSION', 'NEWS']
    const newSignals: {
      id: string
      type: string
      title: string
      description: string | null
      source_url: string | null
      detected_at: Date
    }[] = []

    if (haikuParsed.signals?.length > 0) {
      for (const s of haikuParsed.signals.slice(0, 5)) {
        const type = validTypes.includes(s.type) ? s.type : 'NEWS'
        const existingSignal = await prisma.signal.findFirst({
          where: { lead_id: id, title: s.title || '' },
        })
        if (!existingSignal && s.title) {
          const created = await prisma.signal.create({
            data: {
              lead_id: id,
              type: type as SignalType,
              title: s.title,
              description: s.description || null,
              source_url: s.source_url || null,
            },
          })
          newSignals.push(created)
        }
      }
    }

    logLeadActivity({
      leadId: id,
      type: 'ANALYZED',
      title: `Analyse IA — ICP ${icpScore}, Timing ${timingScore}`,
      description: haikuParsed.summary || null,
      metadata: {
        icp_score: icpScore,
        timing_score: timingScore,
        signals_count: newSignals.length,
      },
    })

    await consumeCredits(workspaceId, 'ai', AI_CREDIT_COST['lead-analysis'], 'lead-analysis')

    return NextResponse.json({
      success: true,
      summary: haikuParsed.summary,
      reason: haikuParsed.reason,
      icp_score: icpScore,
      timing_score: timingScore,
      signalsCount: newSignals.length,
      signals: newSignals,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    logError('generate-summary', error)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
