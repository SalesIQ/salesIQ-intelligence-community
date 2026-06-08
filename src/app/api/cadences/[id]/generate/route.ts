import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import Anthropic from '@anthropic-ai/sdk'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'
import { sanitizeShortField, sanitizeLongField, sanitizeSignalList } from '@/lib/prompt-sanitize'
import { getCadencePrompts } from '@/lib/prompts/cadence'
import { recordClaudeCall } from '@/lib/usage/record'
import { checkCredits } from '@/lib/credits/guard'
import { consumeCredits } from '@/lib/credits/service'
import { AI_CREDIT_COST } from '@/lib/credits/cost'

const STEP_TEMPLATES: Record<string, { channel: string; delay: number; label: string }[]> = {
  email_only: [
    { channel: 'email', delay: 0, label: 'Email initial' },
    { channel: 'email', delay: 3, label: 'Relance email 1' },
    { channel: 'email', delay: 5, label: 'Relance email 2' },
    { channel: 'email', delay: 7, label: 'Email de rupture' },
  ],
  linkedin_only: [
    { channel: 'linkedin_invite', delay: 0, label: 'Invitation LinkedIn (sans message)' },
    { channel: 'linkedin_message', delay: 2, label: 'Message LinkedIn 1' },
    { channel: 'linkedin_message', delay: 5, label: 'Message LinkedIn 2' },
  ],
  mix: [
    { channel: 'linkedin_invite', delay: 0, label: 'Invitation LinkedIn (sans message)' },
    { channel: 'linkedin_message', delay: 2, label: 'Message LinkedIn' },
    { channel: 'email', delay: 4, label: 'Email initial' },
    { channel: 'email', delay: 7, label: 'Relance email' },
    { channel: 'email', delay: 10, label: 'Email de rupture' },
  ],
}

export const maxDuration = 120

async function callWithRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn()
    } catch (err: any) {
      const status = err?.status ?? err?.error?.status
      if ((status === 529 || status === 429) && attempt < maxAttempts) {
        const delay = Math.pow(2, attempt) * 1000 // 2s, 4s, 8s
        console.log(
          `[cadence-generate] Anthropic ${status}, retry ${attempt}/${maxAttempts} in ${delay}ms`,
        )
        await new Promise((r) => setTimeout(r, delay))
        continue
      }
      throw err
    }
  }
  throw new Error('Unreachable')
}

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const workspaceId = await requireWorkspaceId()

    const cadence = await prisma.cadence.findFirst({
      where: { id, workspace_id: workspaceId },
      include: {
        contacts: {
          include: {
            contact: {
              include: {
                lead: { include: { signals: true } },
              },
            },
          },
        },
      },
    })

    if (!cadence) {
      return NextResponse.json({ success: false, error: 'Cadence introuvable' }, { status: 404 })
    }

    // One Claude call per contact — gate on the estimated total cost upfront.
    const denied = await checkCredits(
      workspaceId,
      'ai',
      Math.max(1, cadence.contacts.length) * AI_CREDIT_COST['cadence-message'],
    )
    if (denied) return denied

    // Get sender profile + workspace locale for context and prompt selection.
    const [profile, workspace] = await Promise.all([
      prisma.workspaceProfile.findFirst({ where: { workspace_id: workspaceId } }),
      prisma.workspace.findUnique({ where: { id: workspaceId }, select: { locale: true } }),
    ])

    await prisma.cadence.update({ where: { id }, data: { status: 'generating' } })
    await prisma.cadenceStep.deleteMany({ where: { cadence_id: id } })

    const template = STEP_TEMPLATES[cadence.type] || STEP_TEMPLATES.mix
    const isCustom = cadence.mode === 'custom' && cadence.guidelines

    // Pick the prompt templates matching the workspace's locale (fr by default).
    const prompts = getCadencePrompts(workspace?.locale)

    // Sanitize workspace profile fields before injecting into the prompt.
    const senderContext = prompts.buildSenderContext({
      companyName: sanitizeShortField(profile?.company_name),
      description: sanitizeLongField(profile?.description, 800),
      valueProp: sanitizeLongField(profile?.value_prop, 500),
      tone: sanitizeShortField(profile?.tone),
      avoidWords: sanitizeShortField(profile?.avoid_words, 500),
    })

    // Guidelines are owner-provided but still capped to prevent context-window abuse.
    const sanitizedGuidelines = sanitizeLongField(cadence.guidelines, 2000)
    const guidelinesBlock =
      isCustom && sanitizedGuidelines ? prompts.buildGuidelinesBlock(sanitizedGuidelines) : ''

    const stepsDesc = template
      .map((t, i) => `${i + 1}. ${t.label} (${t.channel}) — J+${t.delay}`)
      .join('\n')

    const client = new Anthropic()
    let stepCounter = 0

    // Generate personalized messages for EACH contact
    for (const cc of cadence.contacts) {
      const contact = cc.contact
      const lead = contact.lead

      // Sanitize all untrusted fields before interpolation into the prompt.
      // These come from enrichment APIs, scraping, RSS, and LinkedIn data — any
      // of which an attacker can influence.
      const contactName = sanitizeShortField(contact.full_name, 150) || 'N/A'
      const contactTitle = sanitizeShortField(contact.job_title, 200) || 'N/A'
      const companyName = sanitizeShortField(lead.company_name, 200)

      const contactContext = prompts.buildContactContext({
        contactName,
        contactTitle,
        companyName,
        industry: sanitizeShortField(lead.industry, 150),
        country: sanitizeShortField(lead.country, 100),
        aiSummary: sanitizeLongField(lead.ai_summary, 1500),
        aiReason: sanitizeLongField(lead.ai_reason, 1000),
        signals: sanitizeSignalList(lead.signals).join(', '),
      })

      const response = await callWithRetry(() =>
        client.messages.create({
          model: 'claude-sonnet-4-6',
          max_tokens: 1500,
          system: prompts.buildSystemPrompt(senderContext, guidelinesBlock),
          messages: [
            {
              role: 'user',
              content: prompts.buildUserMessage(contactContext, stepsDesc, companyName),
            },
          ],
        }),
      )
      await recordClaudeCall(workspaceId, 'cadence-generate', response)
      await consumeCredits(workspaceId, 'ai', AI_CREDIT_COST['cadence-message'], 'cadence-message')

      const text = response.content
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .filter((b: any) => b.type === 'text')
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((b: any) => b.text)
        .join('')

      const cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '')
      const start = cleaned.indexOf('{')
      const end = cleaned.lastIndexOf('}')

      let generatedSteps: { step_number: number; subject?: string; message?: string }[] = []
      if (start !== -1 && end !== -1) {
        try {
          const parsed = JSON.parse(cleaned.slice(start, end + 1))
          generatedSteps = parsed.steps || []
        } catch {
          /* ignore parse errors */
        }
      }

      // Save steps for this contact
      for (let i = 0; i < template.length; i++) {
        const t = template[i]
        const generated = generatedSteps.find((g) => g.step_number === i + 1)
        stepCounter++

        // LinkedIn invites are always sent without a message
        const isInvite = t.channel === 'linkedin_invite'

        await prisma.cadenceStep.create({
          data: {
            cadence_id: id,
            contact_id: contact.id,
            step_number: stepCounter,
            channel: t.channel,
            delay_days: t.delay,
            subject: isInvite ? null : generated?.subject || null,
            message: isInvite
              ? ''
              : generated?.message || `[Message pour ${contactName} — étape ${i + 1}]`,
          },
        })
      }

      // Small delay between contacts to avoid rate limiting
      if (cadence.contacts.indexOf(cc) < cadence.contacts.length - 1) {
        await new Promise((r) => setTimeout(r, 300))
      }
    }

    await prisma.cadence.update({ where: { id }, data: { status: 'ready' } })

    return NextResponse.json({ success: true, stepsGenerated: stepCounter })
  } catch (error) {
    logError('cadence-generate', error)
    const { id } = await params
    await prisma.cadence.update({ where: { id }, data: { status: 'draft' } }).catch(() => {})
    const message = error instanceof Error ? error.message : 'Erreur serveur'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
