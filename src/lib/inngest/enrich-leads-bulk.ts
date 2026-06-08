import { inngest } from '@/lib/inngest'
import { prisma } from '@/lib/prisma'
import { enrichLeadLinkedIn } from '@/lib/enrichment/bulk'
import { enrichFromWebsite } from '@/lib/enrichment/website'
import { syncLeadEnrichment } from '@/lib/global-companies/lead-sync'
import { analyzeLeadAI } from '@/lib/enrichment/analyze'
import { assertCredits } from '@/lib/credits/service'
import { AI_CREDIT_COST } from '@/lib/credits/cost'

/**
 * Bulk enrich leads: LinkedIn enrichment + AI analysis for each lead.
 * Processes sequentially with random delays (2-5s) between leads.
 * Concurrency limited to 1 per workspace.
 */
export const enrichLeadsBulk = inngest.createFunction(
  {
    id: 'enrich-leads-bulk',
    concurrency: {
      limit: 1,
      key: 'event.data.workspaceId',
    },
    retries: 1,
    triggers: [{ event: 'enrichment/bulk-enrich' }],
  },
  async ({ event, step }) => {
    const jobId = event.data.jobId as string
    const workspaceId = event.data.workspaceId as string
    const userId = event.data.userId as string | undefined

    // Load all pending leads for this job
    const jobLeads = await step.run('load-leads', async () => {
      const leads = await prisma.enrichmentJobLead.findMany({
        where: { job_id: jobId, status: 'pending' },
        orderBy: { id: 'asc' },
        select: { id: true, lead_id: true, lead_name: true },
      })
      // Mark job as processing
      await prisma.enrichmentJob.update({
        where: { id: jobId },
        data: { status: 'processing', started_at: new Date() },
      })
      return leads
    })

    if (jobLeads.length === 0) {
      await step.run('complete-empty', async () => {
        await prisma.enrichmentJob.update({
          where: { id: jobId },
          data: { status: 'completed', completed_at: new Date() },
        })
      })
      return { status: 'completed', processed: 0 }
    }

    let succeeded = 0
    let failed = 0

    for (let i = 0; i < jobLeads.length; i++) {
      const jobLead = jobLeads[i]

      // Random delay between leads (2-5s) — human-like
      if (i > 0) {
        const delay = Math.floor(Math.random() * 500)
        await step.sleep(`delay-${i}`, `${delay}ms`)
      }

      // Check if job was cancelled
      const jobStatus = await step.run(`check-status-${i}`, async () => {
        const job = await prisma.enrichmentJob.findUnique({
          where: { id: jobId },
          select: { status: true },
        })
        return job?.status
      })

      if (jobStatus === 'cancelled') {
        return { status: 'cancelled', processed: i, succeeded, failed }
      }

      // Stop gracefully if the workspace has run out of AI credits (Cloud only).
      const creditsOk = await step.run(`credits-${i}`, async () => {
        try {
          await assertCredits(workspaceId, 'ai', AI_CREDIT_COST['lead-analysis'])
          return true
        } catch {
          return false
        }
      })
      if (!creditsOk) {
        await step.run(`pause-credits-${i}`, async () => {
          await prisma.enrichmentJob.update({
            where: { id: jobId },
            data: {
              status: 'paused',
              error_message: 'Crédits IA épuisés',
              processed: i,
              succeeded,
              failed,
            },
          })
        })
        return { status: 'paused', processed: i, succeeded, failed }
      }

      const result = await step.run(`enrich-${i}-${jobLead.lead_id}`, async () => {
        try {
          // Step 1: LinkedIn enrichment
          await prisma.enrichmentJobLead.update({
            where: { id: jobLead.id },
            data: { status: 'enriching', started_at: new Date() },
          })

          const enrichResult = await enrichLeadLinkedIn(jobLead.lead_id, workspaceId, userId)

          if (enrichResult.dailyLimitReached) {
            return { status: 'daily_limit' as const }
          }

          // Step 2: Website scraping (phone, email, address)
          const lead = await prisma.lead.findUnique({
            where: { id: jobLead.lead_id },
            select: { id: true, domain: true, phone: true, email: true, address: true },
          })
          if (lead?.domain && (!lead.phone || !lead.email)) {
            const websiteResult = await enrichFromWebsite({ domain: lead.domain })
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const websiteUpdates: Record<string, any> = {}
            if (websiteResult.phone && !lead.phone) websiteUpdates.phone = websiteResult.phone
            if (websiteResult.email && !lead.email) websiteUpdates.email = websiteResult.email
            if (websiteResult.address && !lead.address)
              websiteUpdates.address = websiteResult.address
            if (Object.keys(websiteUpdates).length > 0) {
              await syncLeadEnrichment({
                leadId: jobLead.lead_id,
                newFields: websiteUpdates,
                source: 'WEBSITE_SCRAPING',
              })
            }
          }

          // Step 3: AI analysis
          await prisma.enrichmentJobLead.update({
            where: { id: jobLead.id },
            data: { status: 'analyzing' },
          })

          const analyzeResult = await analyzeLeadAI(jobLead.lead_id, workspaceId)

          if (analyzeResult.success) {
            await prisma.enrichmentJobLead.update({
              where: { id: jobLead.id },
              data: { status: 'completed', completed_at: new Date() },
            })
            return { status: 'success' as const }
          } else {
            throw new Error(analyzeResult.error || 'Analyse echouee')
          }
        } catch (error) {
          const errMsg = error instanceof Error ? error.message : 'Erreur inconnue'
          console.error(`[enrich-bulk] Lead ${jobLead.lead_id} failed:`, errMsg)

          await prisma.enrichmentJobLead.update({
            where: { id: jobLead.id },
            data: { status: 'failed', error: errMsg, completed_at: new Date() },
          })
          return { status: 'error' as const, error: errMsg }
        }
      })

      if (result.status === 'success') succeeded++
      else if (result.status === 'error') failed++
      else if (result.status === 'daily_limit') {
        // Pause the job — daily LinkedIn limit reached
        await step.run(`pause-${i}`, async () => {
          await prisma.enrichmentJob.update({
            where: { id: jobId },
            data: {
              status: 'paused',
              error_message: 'Limite quotidienne LinkedIn atteinte',
              processed: i,
              succeeded,
              failed,
            },
          })
          await prisma.enrichmentJobLead.update({
            where: { id: jobLead.id },
            data: { status: 'pending', started_at: null },
          })
        })
        return { status: 'paused', processed: i, succeeded, failed }
      }

      // Update job progress
      await step.run(`progress-${i}`, async () => {
        await prisma.enrichmentJob.update({
          where: { id: jobId },
          data: {
            processed: i + 1,
            succeeded,
            failed,
          },
        })
      })
    }

    // Mark job completed
    await step.run('complete', async () => {
      await prisma.enrichmentJob.update({
        where: { id: jobId },
        data: {
          status: 'completed',
          completed_at: new Date(),
          processed: jobLeads.length,
          succeeded,
          failed,
        },
      })
    })

    return { status: 'completed', processed: jobLeads.length, succeeded, failed }
  },
)
