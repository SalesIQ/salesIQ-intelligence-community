import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { id } = await params

    // Verify the parent deal belongs to workspace
    const deal = await prisma.deal.findFirst({ where: { id, workspace_id: workspaceId } })
    if (!deal) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    const { type, title, description } = await req.json()

    const action = await prisma.dealAction.create({
      data: {
        deal_id: id,
        type: type || 'NOTE_ADDED',
        title: title || 'Activité ajoutée',
        description: description || null,
      },
    })

    return NextResponse.json({ success: true, action })
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Erreur'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
