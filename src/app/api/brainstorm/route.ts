import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { logError } from '@/lib/logger'
import Anthropic from '@anthropic-ai/sdk'
import { LeadSource } from '@prisma/client'
import { prepareLeadWithGlobalCompany, syncLeadEnrichment } from '@/lib/global-companies/lead-sync'
import { recordClaudeCall } from '@/lib/usage/record'
import { checkCredits } from '@/lib/credits/guard'
import { consumeCredits } from '@/lib/credits/service'
import { AI_CREDIT_COST } from '@/lib/credits/cost'

export const maxDuration = 120

/**
 * GET /api/brainstorm — Fetch the last 5 brainstorm results.
 */
export async function GET() {
  try {
    const workspaceId = await requireWorkspaceId()

    const history = await prisma.searchHistory.findMany({
      where: { workspace_id: workspaceId, type: 'brainstorm' },
      orderBy: { created_at: 'desc' },
      take: 5,
      select: {
        id: true,
        query: true,
        results_count: true,
        result_data: true,
        created_at: true,
      },
    })

    // Re-check CRM status for all leads across all history items

    const allNames: string[] = []
    for (const h of history) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = h.result_data as any
      if (data?.categories) {
        for (const cat of data.categories) {
          for (const lead of cat.leads || []) {
            if (lead.company_name) allNames.push(lead.company_name)
          }
        }
      }
    }

    const existingLeads =
      allNames.length > 0
        ? await prisma.lead.findMany({
            where: {
              workspace_id: workspaceId,
              company_name: { in: [...new Set(allNames)] },
              crm_status: { not: null },
            },
            select: { id: true, company_name: true },
          })
        : []
    const existingMap: Record<string, string> = {}
    for (const l of existingLeads) {
      existingMap[l.company_name.toLowerCase()] = l.id
    }

    // Annotate history results with current CRM status
    const enrichedHistory = history.map((h) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = h.result_data as any
      if (data?.categories) {
        for (const cat of data.categories) {
          for (const lead of cat.leads || []) {
            const crmId = existingMap[lead.company_name?.toLowerCase()]
            lead.alreadyInCrm = !!crmId
            lead.crmLeadId = crmId || null
          }
        }
      }
      return {
        id: h.id,
        query: h.query,
        resultsCount: h.results_count,
        resultData: data,
        createdAt: h.created_at.toISOString(),
      }
    })

    return NextResponse.json({ success: true, history: enrichedHistory })
  } catch (error) {
    logError('brainstorm-history', error)
    return NextResponse.json({ success: false, error: 'Erreur' }, { status: 500 })
  }
}

interface BrainstormLead {
  company_name: string
  domain?: string
  industry?: string
  country?: string
  category: string
  reason: string
  target_persona?: string
}

interface BrainstormResult {
  categories: {
    name: string
    description: string
    leads: BrainstormLead[]
  }[]
}

/**
 * POST /api/brainstorm
 *
 * Mode brainstorming : Claude Sonnet genere des suggestions d'entreprises
 * basees sur la description du business de l'utilisateur, sans recherche web.
 *
 * Body: { prompt: string, action?: 'generate' | 'import', leadIds?: string[] }
 */
export async function POST(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const body = await req.json()
    const { prompt, action = 'generate' } = body

    // --- Import mode: save selected brainstorm leads to CRM ---
    if (action === 'import') {
      const { leads } = body as { leads: BrainstormLead[] }
      if (!leads?.length)
        return NextResponse.json(
          { success: false, error: 'Aucun lead a importer' },
          { status: 400 },
        )

      let imported = 0
      for (const lead of leads) {
        const existing = lead.domain
          ? await prisma.lead.findFirst({
              where: { domain: lead.domain, workspace_id: workspaceId },
            })
          : await prisma.lead.findFirst({
              where: { company_name: lead.company_name, workspace_id: workspaceId },
            })

        if (existing) {
          await syncLeadEnrichment({
            leadId: existing.id,
            newFields: {
              company_name: lead.company_name,
              domain: lead.domain || null,
              industry: lead.industry || null,
              country: lead.country || null,
            },
            source: 'DISCOVERY_AI_HAIKU',
          })
          continue
        }

        const firmographics = {
          company_name: lead.company_name,
          domain: lead.domain || null,
          industry: lead.industry || null,
          country: lead.country || null,
          employee_count: null,
        }

        const { global_company_id, seededFields } = await prepareLeadWithGlobalCompany(
          firmographics,
          'DISCOVERY_AI_HAIKU',
        )

        await prisma.lead.create({
          data: {
            workspace_id: workspaceId,
            ...seededFields,
            ...firmographics,
            global_company_id,
            ai_summary: `${lead.category} — ${lead.reason}`,
            target_persona: lead.target_persona || null,
            status: 'discovered',
            source: LeadSource.DISCOVERY,
            crm_status: 'new',
          },
        })
        imported++
      }

      return NextResponse.json({ success: true, imported })
    }

    // --- Generate mode: brainstorm with Claude ---
    if (!prompt?.trim()) {
      return NextResponse.json({ success: false, error: 'Prompt requis' }, { status: 400 })
    }

    const denied = await checkCredits(workspaceId, 'ai', AI_CREDIT_COST['brainstorm'])
    if (denied) return denied

    // Get workspace context for better suggestions
    const profile = await prisma.workspaceProfile.findUnique({
      where: { workspace_id: workspaceId },
      select: { company_name: true, description: true, value_prop: true, target_icp: true },
    })

    const contextParts: string[] = []
    if (profile?.company_name) contextParts.push(`Entreprise: ${profile.company_name}`)
    if (profile?.description) contextParts.push(`Description: ${profile.description}`)
    if (profile?.value_prop) contextParts.push(`Proposition de valeur: ${profile.value_prop}`)
    if (profile?.target_icp) contextParts.push(`ICP actuel: ${profile.target_icp}`)
    const context =
      contextParts.length > 0 ? `\n\nContexte du workspace:\n${contextParts.join('\n')}` : ''

    const anthropic = new Anthropic()

    const response = await anthropic.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 6000,
      messages: [
        {
          role: 'user',
          content: `Tu es un expert en strategie commerciale B2B. L'utilisateur va decrire son business, son produit ou son service. Tu dois generer une liste structuree d'entreprises, institutions ou organisations qui pourraient etre des clients potentiels.

Regles:
- Organise les suggestions par CATEGORIES (ex: "Aeroports & Gares", "Universites", "Hopitaux", etc.)
- Pour chaque categorie, propose 3 a 6 entreprises CONCRETES avec leur nom reel
- Maximum 35 entreprises au total
- Pour chaque entreprise, explique POURQUOI elle serait cliente (en 1 phrase)
- Suggere le persona a cibler (titre du poste)
- Inclus le pays et le secteur quand c'est pertinent
- Sois creatif : propose des categories auxquelles l'utilisateur n'aurait pas pense
- Concentre-toi sur des entreprises reelles et connues
- Si une geographie est mentionnee, respecte-la${context}

Reponds UNIQUEMENT en JSON valide avec cette structure exacte, sans texte avant ou apres:
{
  "categories": [
    {
      "name": "Nom de la categorie",
      "description": "Pourquoi cette categorie est pertinente (1 phrase)",
      "leads": [
        {
          "company_name": "Nom reel de l'entreprise",
          "domain": "domaine.com ou null si inconnu",
          "industry": "Secteur",
          "country": "Pays",
          "category": "Nom de la categorie",
          "reason": "Pourquoi cette entreprise serait cliente",
          "target_persona": "Titre du poste a cibler"
        }
      ]
    }
  ]
}

Prompt de l'utilisateur:
${prompt}`,
        },
      ],
    })
    await recordClaudeCall(workspaceId, 'brainstorm', response)
    await consumeCredits(workspaceId, 'ai', AI_CREDIT_COST['brainstorm'], 'brainstorm')

    // Parse response
    console.log(
      `[brainstorm] stop_reason: ${response.stop_reason}, tokens: ${response.usage.output_tokens}/${6000}`,
    )
    const textBlock = response.content.find((b) => b.type === 'text')
    if (!textBlock || textBlock.type !== 'text') {
      return NextResponse.json({ success: false, error: 'Pas de reponse' }, { status: 500 })
    }

    // If response was truncated (hit max_tokens), the JSON is incomplete
    if (response.stop_reason === 'max_tokens') {
      console.error('[brainstorm] Response truncated — max_tokens reached')
    }

    let result: BrainstormResult
    try {
      // Extract JSON from response (handle markdown blocks, text before/after JSON)
      let jsonStr = textBlock.text.trim()
      if (jsonStr.startsWith('```')) {
        jsonStr = jsonStr.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '')
      }
      // Find the outermost JSON object
      const firstBrace = jsonStr.indexOf('{')
      const lastBrace = jsonStr.lastIndexOf('}')
      if (firstBrace !== -1 && lastBrace > firstBrace) {
        jsonStr = jsonStr.slice(firstBrace, lastBrace + 1)
      }
      result = JSON.parse(jsonStr)
    } catch {
      console.error('[brainstorm] Failed to parse JSON:', textBlock.text.slice(0, 500))
      const truncated = response.stop_reason === 'max_tokens'
      return NextResponse.json(
        {
          success: false,
          error: truncated
            ? 'Reponse IA tronquee (trop de resultats). Reessayez avec un prompt plus precis.'
            : 'Erreur de parsing de la reponse IA. Reessayez.',
        },
        { status: 500 },
      )
    }

    // Check which companies already exist in the CRM
    const allNames = result.categories.flatMap((c) => c.leads.map((l) => l.company_name))
    const existingLeads =
      allNames.length > 0
        ? await prisma.lead.findMany({
            where: {
              workspace_id: workspaceId,
              company_name: { in: allNames },
              crm_status: { not: null },
            },
            select: { id: true, company_name: true },
          })
        : []
    const existingMap: Record<string, string> = {}
    for (const l of existingLeads) {
      existingMap[l.company_name.toLowerCase()] = l.id
    }

    // Annotate leads with CRM status
    for (const cat of result.categories) {
      for (const lead of cat.leads) {
        const crmId = existingMap[lead.company_name.toLowerCase()]
        if (crmId) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ;(lead as any).alreadyInCrm = true
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ;(lead as any).crmLeadId = crmId
        }
      }
    }

    // Save brainstorm result to history
    const totalLeads = result.categories.reduce((sum, c) => sum + c.leads.length, 0)
    await prisma.searchHistory.create({
      data: {
        workspace_id: workspaceId,
        query: prompt.trim(),
        type: 'brainstorm',
        results_count: totalLeads,
        result_data: result as unknown as import('@prisma/client').Prisma.InputJsonValue,
      },
    })

    return NextResponse.json({ success: true, result })
  } catch (error) {
    logError('brainstorm', error)
    const msg = error instanceof Error ? error.message : 'Erreur'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
