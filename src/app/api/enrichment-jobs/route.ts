import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import { logError } from '@/lib/logger'
import { inngest } from '@/lib/inngest'

/**
 * POST — Create a new enrichment job.
 * GET — List jobs for the workspace (active + recent).
 */
export async function POST(req: NextRequest) {
  try {
    const { userId, workspaceId } = await requireUser()
    const { leadIds } = (await req.json()) as { leadIds: string[] }

    if (!leadIds?.length) {
      return NextResponse.json({ success: false, error: 'Aucun lead selectionne' }, { status: 400 })
    }

    // Validate leads belong to workspace and aren't already analyzed
    const leads = await prisma.lead.findMany({
      where: { id: { in: leadIds }, workspace_id: workspaceId, is_analyzed: false },
      select: { id: true, company_name: true },
    })

    if (leads.length === 0) {
      return NextResponse.json(
        { success: false, error: 'Toutes les entreprises sont deja analysees' },
        { status: 400 },
      )
    }

    // Cancel any existing active job for this workspace
    await prisma.enrichmentJob.updateMany({
      where: { workspace_id: workspaceId, status: { in: ['pending', 'processing'] } },
      data: { status: 'cancelled' },
    })

    // Create job
    const job = await prisma.enrichmentJob.create({
      data: {
        workspace_id: workspaceId,
        status: 'pending',
        total_leads: leads.length,
        created_by: userId,
        leads: {
          create: leads.map((l) => ({
            lead_id: l.id,
            lead_name: l.company_name,
            status: 'pending',
          })),
        },
      },
    })

    // Send event to Inngest
    await inngest.send({
      name: 'enrichment/bulk-enrich',
      data: {
        jobId: job.id,
        workspaceId,
        userId,
      },
    })

    return NextResponse.json({ success: true, jobId: job.id, totalLeads: leads.length })
  } catch (error) {
    logError('enrichment-jobs-create', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}

export async function GET() {
  try {
    const { workspaceId } = await requireUser()

    const jobs = await prisma.enrichmentJob.findMany({
      where: { workspace_id: workspaceId },
      orderBy: { created_at: 'desc' },
      take: 5,
      include: {
        leads: {
          select: {
            id: true,
            lead_id: true,
            lead_name: true,
            status: true,
            started_at: true,
            completed_at: true,
          },
          orderBy: { id: 'asc' },
        },
      },
    })

    return NextResponse.json({ success: true, jobs })
  } catch (error) {
    logError('enrichment-jobs-list', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
