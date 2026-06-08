import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'

// PATCH — update a step's message/subject
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; stepId: string }> },
) {
  try {
    const { id, stepId } = await params
    const workspaceId = await requireWorkspaceId()

    // Verify cadence belongs to workspace
    const cadence = await prisma.cadence.findFirst({ where: { id, workspace_id: workspaceId } })
    if (!cadence) {
      return NextResponse.json({ success: false, error: 'Cadence introuvable' }, { status: 404 })
    }

    const { subject, message } = await req.json()

    const step = await prisma.cadenceStep.update({
      where: { id: stepId },
      data: {
        ...(subject !== undefined ? { subject } : {}),
        ...(message !== undefined ? { message } : {}),
        edited: true,
      },
    })

    return NextResponse.json({ success: true, step })
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Erreur serveur'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
