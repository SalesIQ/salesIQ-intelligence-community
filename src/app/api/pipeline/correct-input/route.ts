import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import Anthropic from '@anthropic-ai/sdk'

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export async function POST(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const body = (await req.json()) as { text: string; type: 'jobTitle' | 'sector' | 'geography' }
    const { text, type } = body

    if (!text?.trim()) {
      return NextResponse.json({ corrected: text })
    }

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    const response = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 50,
      system:
        'You are a spell checker. Correct typos only. Return ONLY the corrected text, nothing else. Preserve the original language (FR or EN). Do not translate. Do not add explanations.',
      messages: [{ role: 'user', content: `Correct this ${type}: ${text.trim()}` }],
    })

    const corrected = response.content.find((b) => b.type === 'text')?.text?.trim() || text.trim()
    return NextResponse.json({ corrected })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[correct-input] Error:', message)
    // Fall back to original text on error
    return NextResponse.json({ corrected: '' })
  }
}
