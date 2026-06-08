import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { inngest } from '@/lib/inngest'
import { logError } from '@/lib/logger'

const MAX_PER_IMPORT = 20

export async function POST(req: NextRequest) {
  try {
    const { userId, workspaceId } = await requireUser()
    const { people } = await req.json()

    if (!people?.length) {
      return NextResponse.json({ error: 'Aucun contact selectionne' }, { status: 400 })
    }

    if (people.length > MAX_PER_IMPORT) {
      return NextResponse.json(
        { error: `Maximum ${MAX_PER_IMPORT} contacts par import` },
        { status: 400 },
      )
    }

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    // Create import job in DB
    const job = await prisma.importJob.create({
      data: {
        workspace_id: workspaceId,
        type: 'linkedin_people',
        status: 'pending',
        total: people.length,
        created_by: userId,
      },
    })

    // Send event to Inngest
    await inngest.send({
      name: 'linkedin/import-people',
      data: {
        people,
        workspaceId,
        userId,
        jobId: job.id,
      },
    })

    return NextResponse.json({ success: true, jobId: job.id })
  } catch (error) {
    logError('import-people-bulk', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}

// GET — Check job status
export async function GET(req: NextRequest) {
  try {
    await requireUser()
    const jobId = req.nextUrl.searchParams.get('jobId')
    if (!jobId) return NextResponse.json({ error: 'jobId requis' }, { status: 400 })

    const job = await prisma.importJob.findUnique({ where: { id: jobId } })
    if (!job) return NextResponse.json({ error: 'Job introuvable' }, { status: 404 })

    return NextResponse.json({
      status: job.status,
      total: job.total,
      processed: job.processed,
      succeeded: job.succeeded,
      failed: job.failed,
      error_message: job.error_message,
    })
  } catch (error) {
    logError('import-people-bulk-status', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
