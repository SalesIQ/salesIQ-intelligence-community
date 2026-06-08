/**
 * Shared AI analysis logic for leads.
 * Extracted from generate-summary route for reuse in bulk jobs.
 */

import { prisma } from '@/lib/prisma'
import { SignalType } from '@prisma/client'
import Anthropic from '@anthropic-ai/sdk'
import { serperMultiSearch, formatSerperForClaude } from '@/lib/serper'
import { getFirmographics } from '@/lib/global-companies/read-helpers'
import { recordClaudeCall } from '@/lib/usage/record'
import { consumeCredits } from '@/lib/credits/service'
import { AI_CREDIT_COST } from '@/lib/credits/cost'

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
    return stripHtml(html).slice(0, 4000)
  } catch {
    return ''
  }
}

export interface AnalyzeResult {
  success: boolean
  summary?: string
  reason?: string
  icp_score?: number
  timing_score?: number
  signalsCount?: number
  error?: string
}

/**
 * Run the full AI analysis on a lead (Serper + Website + Haiku + Sonnet).
 * Does NOT require auth — workspaceId is passed directly.
 */
export async function analyzeLeadAI(leadId: string, workspaceId: string): Promise<AnalyzeResult> {
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    include: { global_company: true },
  })
  if (!lead) return { success: false, error: 'Lead introuvable' }

  const firm = getFirmographics(lead)
  const profile = await prisma.workspaceProfile.findFirst({ where: { workspace_id: workspaceId } })
  const client = new Anthropic()

  // Step 1+2: Serper + website fetch in parallel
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
        operation: 'bulk-lead-analysis',
      },
    ),
    firm.domain ? fetchWebsiteText(firm.domain) : Promise.resolve(''),
  ])

  const newsResults = serperData.results.filter((r) => r.type === 'news').slice(0, 10)
  const searchResults = serperData.results.filter((r) => r.type === 'search').slice(0, 5)
  const limitedData = {
    ...serperData,
    results: [...newsResults, ...searchResults],
    totalResults: newsResults.length + searchResults.length,
  }
  const serperText = formatSerperForClaude(limitedData)

  // Step 3: Haiku extraction
  let inputForHaiku = `Entreprise : ${firm.company_name}\nDomaine : ${firm.domain || 'inconnu'}\nSecteur : ${firm.industry || 'inconnu'}\nPays : ${firm.country || 'inconnu'}\n\n`
  if (websiteText) inputForHaiku += `=== SITE WEB DE L'ENTREPRISE ===\n${websiteText}\n\n`
  if (serperText) inputForHaiku += serperText
  if (!websiteText && !serperText)
    inputForHaiku += 'Aucune donnee trouvee. Base-toi sur tes connaissances si possible.'

  const haikuResponse = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 800,
    system: `Tu es un assistant de vente B2B. Analyse les informations fournies sur une entreprise.

Fournis :
1. Un resume concis (2-3 phrases) de ce que fait l'entreprise
2. Une raison concrete de les contacter basee sur leur activite recente
3. Les signaux business recents detectes
4. Le secteur d'activite de l'entreprise (ex: SaaS, Cybersecurite, Fintech, Sante, BTP, Energie...)

N'INVENTE JAMAIS de signaux. Un signal doit etre un EVENEMENT RECENT VERIFIABLE mentionne explicitement dans les resultats. Si aucun signal n'est trouve, retourne "signals": [].

Retourne UNIQUEMENT du JSON brut :
{"summary":"resume...","reason":"raison de contacter...","industry":"secteur parmi la liste","signals":[{"type":"FUNDRAISING","title":"max 10 mots","description":"max 10 mots","source_url":"url"}]}
Maximum 5 signaux. Types : FUNDRAISING, HIRING, EXPANSION, NEWS.`,
    messages: [{ role: 'user', content: inputForHaiku }],
  })
  await recordClaudeCall(workspaceId, 'bulk-lead-analysis', haikuResponse)

  const haikuText = haikuResponse.content
    .filter((b: any) => b.type === 'text')
    .map((b: any) => b.text)
    .join('')
  const haikuCleaned = haikuText.replace(/```json\s*/g, '').replace(/```\s*/g, '')
  const haikuStart = haikuCleaned.indexOf('{')
  const haikuEnd = haikuCleaned.lastIndexOf('}')
  if (haikuStart === -1 || haikuEnd === -1) return { success: false, error: 'Reponse IA invalide' }

  const haikuParsed = JSON.parse(haikuCleaned.slice(haikuStart, haikuEnd + 1))

  // Step 4: Sonnet scoring
  const icpContext =
    profile?.description || profile?.value_prop
      ? `Profil de l'utilisateur :\n${profile.company_name ? `Entreprise : ${profile.company_name}` : ''}\n${profile.description ? `Description : ${profile.description}` : ''}\n${profile.value_prop ? `Proposition de valeur : ${profile.value_prop}` : ''}`
      : 'Score selon un profil client B2B generique.'

  const scoringInput = `${icpContext}\n\nEntreprise analysee : ${firm.company_name} (${firm.industry || 'N/A'}, ${firm.country || 'N/A'})\nResume : ${haikuParsed.summary || 'Pas de resume'}\nSignaux : ${haikuParsed.signals?.map((s: { type: string; title: string }) => `${s.type}: ${s.title}`).join(', ') || 'Aucun signal'}\n\nScore cette entreprise :\n- icp_score (0-100) : compatibilite avec le profil client. Differencie fortement.\n- timing_score (0-100) : urgence de contacter. Pas de signal = 20-30. Signal recent = 70-95.`

  const sonnetResponse = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 100,
    system: 'Retourne UNIQUEMENT du JSON brut : {"icp_score":72,"timing_score":55}',
    messages: [{ role: 'user', content: scoringInput }],
  })
  await recordClaudeCall(workspaceId, 'bulk-lead-scoring', sonnetResponse)

  const sonnetText = sonnetResponse.content
    .filter((b: any) => b.type === 'text')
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
    /* use defaults */
  }

  // Save to DB
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const updateData: Record<string, any> = {
    ai_summary: haikuParsed.summary || null,
    ai_reason: haikuParsed.reason || null,
    icp_score: icpScore,
    timing_score: timingScore,
    has_ai_summary: true,
    has_signals: true,
    has_icp_score: true,
    is_analyzed: true,
    last_scored_at: new Date(),
  }

  // Assign industry if missing and Haiku detected one
  if (!firm.industry && haikuParsed.industry) {
    const { normalizeIndustry } = await import('@/lib/normalization')
    const normalized = normalizeIndustry(haikuParsed.industry)
    updateData.industry = normalized

    // Also sync to GlobalCompany
    if (lead.global_company_id) {
      const { syncLeadEnrichment } = await import('@/lib/global-companies/lead-sync')
      await syncLeadEnrichment({
        leadId,
        newFields: { industry: normalized },
        source: 'DISCOVERY_AI_HAIKU',
      })
    }
  }

  await prisma.lead.update({
    where: { id: leadId },
    data: updateData,
  })

  const validTypes = ['FUNDRAISING', 'HIRING', 'EXPANSION', 'NEWS']
  let signalsCount = 0
  if (haikuParsed.signals?.length > 0) {
    for (const s of haikuParsed.signals.slice(0, 5)) {
      const type = validTypes.includes(s.type) ? s.type : 'NEWS'
      const existing = await prisma.signal.findFirst({
        where: { lead_id: leadId, title: s.title || '' },
      })
      if (!existing && s.title) {
        await prisma.signal.create({
          data: {
            lead_id: leadId,
            type: type as SignalType,
            title: s.title,
            description: s.description || null,
            source_url: s.source_url || null,
          },
        })
        signalsCount++
      }
    }
  }

  await consumeCredits(workspaceId, 'ai', AI_CREDIT_COST['lead-analysis'], 'lead-analysis')

  return {
    success: true,
    summary: haikuParsed.summary,
    reason: haikuParsed.reason,
    icp_score: icpScore,
    timing_score: timingScore,
    signalsCount,
  }
}
