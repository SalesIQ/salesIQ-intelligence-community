import { NextResponse } from 'next/server'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'
import { SIGNAL_RULE_TEMPLATES } from '@/lib/signals/templates'

// GET — list all signal rule templates (static)
export async function GET() {
  try {
    await requireWorkspaceId()
    return NextResponse.json({ success: true, templates: SIGNAL_RULE_TEMPLATES })
  } catch (error) {
    logError('signal-rule-templates', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
