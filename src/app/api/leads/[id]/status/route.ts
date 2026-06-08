import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { logError } from '@/lib/logger'

const statusLabels: Record<string, string> = {
  new: 'Nouveau',
  contacted: 'Contacté',
  in_discussion: 'En discussion',
  won: 'Gagné',
  lost: 'Perdu',
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireWorkspaceId()
    const { id } = await params
    const { status, note } = await req.json()

    if (!status || !statusLabels[status]) {
      return NextResponse.json({ success: false, error: 'Statut invalide' }, { status: 400 })
    }

    await prisma.lead.update({
      where: { id },
      data: {
        crm_status: status,
        crm_status_note: note || undefined,
        crm_status_date: new Date(),
      },
    })

    await prisma.leadAction.create({
      data: {
        lead_id: id,
        type: 'STATUS_CHANGED',
        title: `Statut changé → ${statusLabels[status]}`,
        description: note || null,
      },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    logError('lead-status', error)
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
