import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { refreshConnectionStatus } from '@/lib/linkedin/connection'
import { logError } from '@/lib/logger'

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { userId, workspaceId } = await requireUser()
    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    const { id } = await params
    const status = await refreshConnectionStatus(id, userId)
    if (!status) {
      return NextResponse.json(
        { success: false, error: 'LinkedIn URL manquante ou Unipile non configuré' },
        { status: 400 },
      )
    }
    return NextResponse.json({ success: true, status, checkedAt: new Date().toISOString() })
  } catch (error) {
    logError('contact.check-linkedin-connection', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
