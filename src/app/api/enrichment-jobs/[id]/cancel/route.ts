import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'

/**
 * POST — Cancel an enrichment job.
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { workspaceId } = await requireUser()
    const { id } = await params

    const job = await prisma.enrichmentJob.findFirst({
      where: { id, workspace_id: workspaceId },
    })

    if (!job) return NextResponse.json({ error: 'Job introuvable' }, { status: 404 })

    await prisma.enrichmentJob.update({
      where: { id },
      data: { status: 'cancelled', completed_at: new Date() },
    })

    // Skip remaining pending leads
    await prisma.enrichmentJobLead.updateMany({
      where: { job_id: id, status: 'pending' },
      data: { status: 'skipped' },
    })

    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
