import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'

/**
 * GET — Get job status with all lead statuses.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { workspaceId } = await requireUser()
    const { id } = await params

    const job = await prisma.enrichmentJob.findFirst({
      where: { id, workspace_id: workspaceId },
      include: {
        leads: {
          select: {
            lead_id: true,
            lead_name: true,
            status: true,
            error: true,
            started_at: true,
            completed_at: true,
          },
          orderBy: { id: 'asc' },
        },
      },
    })

    if (!job) return NextResponse.json({ error: 'Job introuvable' }, { status: 404 })

    return NextResponse.json({ success: true, job })
  } catch {
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
