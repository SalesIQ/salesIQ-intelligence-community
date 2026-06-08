import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { logError } from '@/lib/logger'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireWorkspaceId()
    const { id } = await params
    const { title, description } = await req.json()

    if (!title && !description) {
      return NextResponse.json({ success: false, error: 'Contenu requis' }, { status: 400 })
    }

    const action = await prisma.leadAction.create({
      data: {
        lead_id: id,
        type: 'NOTE_ADDED',
        title: title || 'Note ajoutée',
        description: description || null,
      },
    })

    return NextResponse.json({ success: true, action })
  } catch (error) {
    logError('add-note', error)
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
