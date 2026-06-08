import { prisma } from './prisma'
import Anthropic from '@anthropic-ai/sdk'
import { getFirmographics } from '@/lib/global-companies/read-helpers'
import { recordClaudeCall } from '@/lib/usage/record'

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export interface SuccessProfile {
  topIndustries: string[]
  topSignals: string[]
  avgEmployeeCount: number
  topCountries: string[]
  commonKeywords: string[]
}

const DEFAULT_PROFILE: SuccessProfile = {
  topIndustries: ['COMPUTER_SOFTWARE', 'COMPUTER_HARDWARE'],
  topSignals: ['HIRING', 'FUNDRAISING'],
  avgEmployeeCount: 50,
  topCountries: ['Switzerland', 'France', 'Germany'],
  commonKeywords: ['saas', 'b2b', 'commercial', 'croissance'],
}

const STOPWORDS = new Set([
  'avec',
  'dans',
  'pour',
  'leur',
  'leurs',
  'cette',
  'dont',
  'plus',
  'comme',
  'sont',
  'aussi',
  'mais',
  'encore',
  'ainsi',
  'autre',
  'autres',
  'faire',
  'entreprise',
  'entre',
  'après',
  'avant',
  'depuis',
  'quand',
  'tout',
  'tous',
])

function topN<T extends string>(counts: Record<T, number>, n: number): T[] {
  return (Object.entries(counts) as [T, number][])
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([k]) => k)
}

export async function buildSuccessProfile(workspaceId: string): Promise<SuccessProfile> {
  try {
    let leads = await prisma.lead.findMany({
      where: { workspace_id: workspaceId, status: 'won' },
      include: { signals: true, global_company: true },
      take: 200,
    })

    if (leads.length < 3) {
      leads = await prisma.lead.findMany({
        where: { workspace_id: workspaceId, status: 'contacted' },
        include: { signals: true, global_company: true },
        take: 200,
      })
    }

    if (leads.length === 0) return DEFAULT_PROFILE

    const industryCounts: Record<string, number> = {}
    const signalCounts: Record<string, number> = {}
    const countryCounts: Record<string, number> = {}
    const wordCounts: Record<string, number> = {}
    let empSum = 0
    let empCount = 0

    for (const lead of leads) {
      const firm = getFirmographics(lead)
      if (firm.industry) industryCounts[firm.industry] = (industryCounts[firm.industry] ?? 0) + 1
      if (firm.country) countryCounts[firm.country] = (countryCounts[firm.country] ?? 0) + 1
      if (firm.employee_count) {
        empSum += firm.employee_count
        empCount++
      }

      for (const s of lead.signals) {
        signalCounts[s.type] = (signalCounts[s.type] ?? 0) + 1
      }

      if (lead.ai_summary) {
        for (const word of lead.ai_summary.toLowerCase().split(/\W+/)) {
          if (word.length > 4 && !STOPWORDS.has(word)) {
            wordCounts[word] = (wordCounts[word] ?? 0) + 1
          }
        }
      }
    }

    const ti = topN(industryCounts, 3)
    const ts = topN(signalCounts, 3)
    const tc = topN(countryCounts, 3)
    const kw = topN(wordCounts, 10)

    return {
      topIndustries: ti.length > 0 ? ti : DEFAULT_PROFILE.topIndustries,
      topSignals: ts.length > 0 ? ts : DEFAULT_PROFILE.topSignals,
      avgEmployeeCount:
        empCount > 0 ? Math.round(empSum / empCount) : DEFAULT_PROFILE.avgEmployeeCount,
      topCountries: tc.length > 0 ? tc : DEFAULT_PROFILE.topCountries,
      commonKeywords: kw.length > 0 ? kw : DEFAULT_PROFILE.commonKeywords,
    }
  } catch {
    return DEFAULT_PROFILE
  }
}

export function computeSimilarityScore(
  lead: {
    industry?: string | null
    employee_count?: number | null
    country?: string | null
    ai_summary?: string | null
    signals: { type: string }[]
  },
  profile: SuccessProfile,
): number {
  let score = 0

  if (lead.industry && profile.topIndustries.includes(lead.industry)) score += 25

  if (lead.signals.some((s) => profile.topSignals.includes(s.type))) score += 25

  if (lead.employee_count != null) {
    const avg = profile.avgEmployeeCount
    if (lead.employee_count >= avg * 0.5 && lead.employee_count <= avg * 1.5) score += 20
  }

  if (lead.country && profile.topCountries.includes(lead.country)) score += 15

  if (lead.ai_summary) {
    const summary = lead.ai_summary.toLowerCase()
    if (profile.commonKeywords.some((kw) => summary.includes(kw.toLowerCase()))) score += 15
  }

  return Math.min(100, score)
}

export interface FollowUpSuggestion {
  message: string
  timing: string
  reason: string
}

export async function generateFollowUpSuggestion(
  lead: {
    company_name: string
    ai_summary?: string | null
    signals: { type: string; title: string }[]
  },
  actions: { type: string; created_at: Date; note?: string | null }[],
  workspaceId?: string,
): Promise<FollowUpSuggestion> {
  const signalsList = lead.signals.map((s) => `- ${s.type}: ${s.title}`).join('\n')
  const actionsHistory = actions
    .map(
      (a) =>
        `- ${a.type} le ${a.created_at.toLocaleDateString('fr-FR')}${a.note ? `: ${a.note}` : ''}`,
    )
    .join('\n')

  // claude-sonnet-4-6 — follow-up suggestion generation (cost optimized)
  const response = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 300,
    system: `Tu es un expert en sales B2B. Génère une suggestion de relance courte et actionnelle.
Format de réponse JSON uniquement :
{
  "message": "suggestion de message de relance (2-3 phrases max, direct, orienté valeur)",
  "timing": "délai recommandé avant d'envoyer (ex: Dans 3 jours, La semaine prochaine)",
  "reason": "pourquoi ce timing (1 phrase)"
}`,
    messages: [
      {
        role: 'user',
        content: `Entreprise : ${lead.company_name}\nRésumé : ${lead.ai_summary ?? '—'}\n\nSignaux :\n${signalsList || '—'}\n\nHistorique des actions :\n${actionsHistory || '— Aucune action'}`,
      },
    ],
  })
  if (workspaceId) await recordClaudeCall(workspaceId, 'follow-up-suggestion', response)

  const text = response.content[0]?.type === 'text' ? response.content[0].text : '{}'
  try {
    const json = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? '{}') as Partial<FollowUpSuggestion>
    return {
      message: json.message ?? 'Relance à personnaliser',
      timing: json.timing ?? 'Dans 3 jours',
      reason: json.reason ?? '',
    }
  } catch {
    return { message: 'Relance à personnaliser', timing: 'Dans 3 jours', reason: '' }
  }
}

export function parseTimingToDays(timing: string): number {
  const lower = timing.toLowerCase()
  const daysMatch = lower.match(/(\d+)\s*jour/)
  if (daysMatch) return parseInt(daysMatch[1])
  if (/semaine/.test(lower)) return 7
  if (/mois/.test(lower)) return 30
  return 3
}
