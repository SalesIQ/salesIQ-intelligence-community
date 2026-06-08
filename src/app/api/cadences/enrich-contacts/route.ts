import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { inngest } from '@/lib/inngest'
import { logError } from '@/lib/logger'

/**
 * POST — Start background enrichment for cadence contacts.
 * GET — Check enrichment job status.
 */
export async function POST(req: NextRequest) {
  try {
    const { userId, workspaceId } = await requireUser()
    const { contactIds, cadenceId } = await req.json()

    if (!contactIds?.length) {
      return NextResponse.json({ error: 'Aucun contact' }, { status: 400 })
    }

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    // Create import job to track progress
    const job = await prisma.importJob.create({
      data: {
        workspace_id: workspaceId,
        type: 'cadence_enrich',
        status: 'pending',
        total: contactIds.length,
        cadence_id: cadenceId || null,
        created_by: userId,
      },
    })

    // Send event to Inngest
    await inngest.send({
      name: 'cadence/enrich-contacts',
      data: {
        contactIds,
        jobId: job.id,
        workspaceId,
        cadenceId: cadenceId || null,
      },
    })

    return NextResponse.json({ success: true, jobId: job.id })
  } catch (error) {
    logError('cadence-enrich-contacts', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}

export async function GET(req: NextRequest) {
  try {
    await requireUser()
    const jobId = req.nextUrl.searchParams.get('jobId')
    const cadenceId = req.nextUrl.searchParams.get('cadenceId')

    let job = null
    if (jobId) {
      job = await prisma.importJob.findUnique({ where: { id: jobId } })
    } else if (cadenceId) {
      // Find the latest enrich job for this cadence
      job = await prisma.importJob.findFirst({
        where: { cadence_id: cadenceId, type: 'cadence_enrich' },
        orderBy: { created_at: 'desc' },
      })
    }
    if (!job)
      return NextResponse.json({ error: 'Job introuvable', status: 'not_found' }, { status: 404 })

    // Parse enrichment details from error_message (JSON)
    let details = { linkedinFound: 0, emailFound: 0 }
    if (job.error_message) {
      try {
        details = JSON.parse(job.error_message)
      } catch {
        /* ignore */
      }
    }

    return NextResponse.json({
      status: job.status,
      total: job.total,
      processed: job.processed,
      linkedinFound: details.linkedinFound,
      emailFound: details.emailFound,
    })
  } catch (error) {
    logError('cadence-enrich-status', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
