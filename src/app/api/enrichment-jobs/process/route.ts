import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { enrichLeadLinkedIn } from '@/lib/enrichment/bulk'
import { analyzeLeadAI } from '@/lib/enrichment/analyze'
import { logError } from '@/lib/logger'
import { getWorkspaceAccess } from '@/lib/billing/trial'

export const maxDuration = 60

/**
 * POST — Process the next lead in an enrichment job.
 * Self-invokes for the next lead after completion.
 * Auth via CRON_SECRET (server-to-server).
 */
export async function POST(req: NextRequest) {
  try {
    // Auth
    const auth = req.headers.get('authorization')
    const secret = process.env.CRON_SECRET || 'salesiq'
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { jobId } = await req.json()
    if (!jobId) return NextResponse.json({ error: 'jobId requis' }, { status: 400 })

    // Load job
    const job = await prisma.enrichmentJob.findUnique({ where: { id: jobId } })
    if (!job) return NextResponse.json({ error: 'Job introuvable' }, { status: 404 })
    if (job.status === 'cancelled' || job.status === 'completed') {
      return NextResponse.json({ status: job.status })
    }

    // Card-less trial: pause the job if the workspace can no longer act.
    const access = await getWorkspaceAccess(job.workspace_id)
    if (!access.productive) {
      await prisma.enrichmentJob.update({
        where: { id: jobId },
        data: { status: 'paused', error_message: 'Essai terminé — abonnez-vous pour continuer' },
      })
      return NextResponse.json({ status: 'paused', reason: 'trial_ended' })
    }

    // Mark as processing if pending
    if (job.status === 'pending') {
      await prisma.enrichmentJob.update({
        where: { id: jobId },
        data: { status: 'processing', started_at: new Date() },
      })
    }

    // Find next pending lead (optimistic lock via status check)
    const nextLead = await prisma.enrichmentJobLead.findFirst({
      where: { job_id: jobId, status: 'pending' },
      orderBy: { id: 'asc' },
    })

    if (!nextLead) {
      // All done
      await prisma.enrichmentJob.update({
        where: { id: jobId },
        data: { status: 'completed', completed_at: new Date() },
      })
      console.log(`[enrichment-job] Job ${jobId} completed`)
      return NextResponse.json({ status: 'completed' })
    }

    // Process this lead
    try {
      // Step 1: LinkedIn enrichment
      await prisma.enrichmentJobLead.update({
        where: { id: nextLead.id },
        data: { status: 'enriching', started_at: new Date() },
      })

      const enrichResult = await enrichLeadLinkedIn(nextLead.lead_id, job.workspace_id)

      if (enrichResult.dailyLimitReached) {
        await prisma.enrichmentJob.update({
          where: { id: jobId },
          data: {
            status: 'paused',
            error_message: 'Limite quotidienne LinkedIn atteinte (100/jour)',
          },
        })
        await prisma.enrichmentJobLead.update({
          where: { id: nextLead.id },
          data: { status: 'pending', started_at: null },
        })
        return NextResponse.json({ status: 'paused' })
      }

      // Step 2: AI analysis (direct call, no HTTP)
      await prisma.enrichmentJobLead.update({
        where: { id: nextLead.id },
        data: { status: 'analyzing' },
      })

      const analyzeResult = await analyzeLeadAI(nextLead.lead_id, job.workspace_id)

      if (analyzeResult.success) {
        await prisma.enrichmentJobLead.update({
          where: { id: nextLead.id },
          data: { status: 'completed', completed_at: new Date() },
        })
        await prisma.enrichmentJob.update({
          where: { id: jobId },
          data: { processed: { increment: 1 }, succeeded: { increment: 1 } },
        })
      } else {
        throw new Error(analyzeResult.error || 'Analyse echouee')
      }
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : 'Erreur inconnue'
      console.error(`[enrichment-job] Lead ${nextLead.lead_id} failed:`, errMsg)

      await prisma.enrichmentJobLead.update({
        where: { id: nextLead.id },
        data: { status: 'failed', error: errMsg, completed_at: new Date() },
      })
      await prisma.enrichmentJob.update({
        where: { id: jobId },
        data: { processed: { increment: 1 }, failed: { increment: 1 } },
      })
    }

    // Self-invoke for next lead (fire-and-forget)
    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000')
    fetch(`${baseUrl}/api/enrichment-jobs/process`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({ jobId }),
    }).catch(() => {})

    return NextResponse.json({ status: 'processing', leadId: nextLead.lead_id })
  } catch (error) {
    logError('enrichment-jobs-process', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
