import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { sendEmail } from '@/lib/email'
import { logError } from '@/lib/logger'
import { z } from 'zod'

const sendSchema = z.object({
  to: z.string().email('Adresse email invalide').max(255),
  subject: z.string().max(500).optional(),
  body: z.string().min(1, 'Message requis').max(50000),
})

/**
 * POST — Send an email via Unipile (with tracking enabled).
 * Body: { to, subject, body }
 */
export async function POST(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const raw = await req.json()
    const parsed = sendSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 },
      )
    }
    const { to, subject, body } = parsed.data

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    const result = await sendEmail(to, subject || '(Sans objet)', body)

    if (!result) {
      return NextResponse.json(
        { success: false, error: 'Envoi échoué — vérifie ta connexion email Unipile' },
        { status: 500 },
      )
    }

    return NextResponse.json({
      success: true,
      messageId: result.messageId,
    })
  } catch (error) {
    logError('email-send', error)
    const msg = error instanceof Error ? error.message : 'Erreur'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
