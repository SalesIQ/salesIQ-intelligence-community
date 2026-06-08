import { inngest } from '@/lib/inngest'
import { prisma } from '@/lib/prisma'
import { LeadSource } from '@prisma/client'
import { prepareLeadWithGlobalCompany } from '@/lib/global-companies/lead-sync'
import { cleanLinkedInName } from '@/lib/clean-linkedin-name'

const MAX_PER_DAY = 85

interface PersonToImport {
  publicIdentifier: string
  name: string
  headline: string | null
  location: string | null
  linkedinUrl: string | null
}

/**
 * Import LinkedIn people one by one with random delays.
 * Each person: fetch full profile via Unipile → create company + contact.
 */
export const importLinkedInPeople = inngest.createFunction(
  {
    id: 'import-linkedin-people',
    concurrency: {
      limit: 1,
      key: 'event.data.workspaceId',
    },
    retries: 1,
    triggers: [{ event: 'linkedin/import-people' }],
  },
  async ({ event, step }) => {
    const people = event.data.people as PersonToImport[]
    const workspaceId = event.data.workspaceId as string
    const userId = event.data.userId as string
    const jobId = event.data.jobId as string

    // Check daily quota
    const todayCount = await step.run('check-quota', async () => {
      const startOfDay = new Date()
      startOfDay.setHours(0, 0, 0, 0)
      return prisma.contact.count({
        where: {
          workspace_id: workspaceId,
          enriched_at: { gte: startOfDay },
          linkedin_search_status: { in: ['found', 'sales_navigator'] },
        },
      })
    })

    if (todayCount >= MAX_PER_DAY) {
      await step.run('quota-exceeded', async () => {
        await prisma.importJob.update({
          where: { id: jobId },
          data: {
            status: 'failed',
            error_message: `Limite quotidienne atteinte (${MAX_PER_DAY}/jour)`,
          },
        })
      })
      return { status: 'quota_exceeded' }
    }

    // Mark job as processing
    await step.run('start-job', async () => {
      await prisma.importJob.update({
        where: { id: jobId },
        data: { status: 'processing' },
      })
    })

    const maxToImport = Math.min(people.length, MAX_PER_DAY - todayCount)
    let imported = 0
    let duplicates = 0
    let failed = 0

    for (let i = 0; i < maxToImport; i++) {
      const person = people[i]

      // Random delay between contacts (3-8 seconds) — human-like
      if (i > 0) {
        const delay = Math.floor(3000 + Math.random() * 5000)
        await step.sleep(`delay-${i}`, `${delay}ms`)
      }

      const result = await step.run(`import-${i}-${person.publicIdentifier}`, async () => {
        try {
          // Fetch full profile via Unipile with linkedin_sections=* for work_experience
          const { getLinkedInAccountIdExported } = await import('@/lib/unipile')
          const accountId = await getLinkedInAccountIdExported(userId)
          const dsn = process.env.UNIPILE_DSN
          const apiKey = process.env.UNIPILE_API_KEY

          if (!accountId || !dsn || !apiKey) {
            return { status: 'error' as const, error: 'LinkedIn non connecté' }
          }

          const profileUrl = `https://${dsn}/api/v1/users/${encodeURIComponent(person.publicIdentifier)}?account_id=${accountId}&linkedin_sections=experience&notify=false`
          const profileRes = await fetch(profileUrl, {
            headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
          })

          if (!profileRes.ok) {
            return { status: 'error' as const, error: `Profile HTTP ${profileRes.status}` }
          }

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const profile: any = await profileRes.json()

          const firstName = profile.first_name
            ? cleanLinkedInName(profile.first_name)
            : cleanLinkedInName(person.name).split(' ')[0] || null
          const lastName = profile.last_name
            ? cleanLinkedInName(profile.last_name)
            : cleanLinkedInName(person.name).split(' ').slice(1).join(' ') || null
          const fullName =
            [firstName, lastName].filter(Boolean).join(' ') || cleanLinkedInName(person.name)
          const cleanLinkedinUrl =
            person.linkedinUrl?.split('?')[0] ||
            (person.publicIdentifier
              ? `https://www.linkedin.com/in/${person.publicIdentifier}`
              : null)

          // Extract company from work_experience (first = current position)
          const pos = profile.work_experience?.[0]
          const companyName = pos?.company || null
          const companyId = pos?.company_id ? String(pos.company_id) : null
          const companyUrl =
            pos?.company_url || (companyId ? `https://www.linkedin.com/company/${companyId}` : null)
          const companyLocation = pos?.location || null
          const companyIndustry = Array.isArray(pos?.industry)
            ? pos.industry[0]
            : pos?.industry || null
          let jobTitle = pos?.position || null

          // Headline fallback if no work_experience
          if (!jobTitle && profile.headline) {
            jobTitle = profile.headline
          }

          if (!fullName) return { status: 'skipped' as const }

          // Check duplicate
          if (cleanLinkedinUrl) {
            const existing = await prisma.contact.findFirst({
              where: { workspace_id: workspaceId, linkedin_url: cleanLinkedinUrl },
              select: { id: true },
            })
            if (existing) return { status: 'duplicate' as const }
          }

          // Find or create company
          let leadId: string

          if (companyName) {
            let existingLead = null
            if (companyUrl) {
              existingLead = await prisma.lead.findFirst({
                where: { workspace_id: workspaceId, linkedin_company: companyUrl },
                select: { id: true },
              })
            }
            if (!existingLead && companyId) {
              existingLead = await prisma.lead.findFirst({
                where: { workspace_id: workspaceId, linkedin_company_id: String(companyId) },
                select: { id: true },
              })
            }
            if (!existingLead) {
              existingLead = await prisma.lead.findFirst({
                where: { workspace_id: workspaceId, company_name: companyName },
                select: { id: true },
              })
            }

            if (existingLead) {
              leadId = existingLead.id
            } else {
              const firmographics = {
                company_name: companyName,
                linkedin_company: companyUrl || null,
                linkedin_company_id: companyId || null,
                industry: companyIndustry,
                address: companyLocation,
              }
              const { global_company_id, seededFields } = await prepareLeadWithGlobalCompany(
                firmographics,
                'UNIPILE_LINKEDIN',
              )
              const lead = await prisma.lead.create({
                data: {
                  workspace_id: workspaceId,
                  ...seededFields,
                  ...firmographics,
                  global_company_id,
                  crm_status: 'new',
                  source: LeadSource.PIPELINE,
                  status: 'discovered',
                },
              })
              leadId = lead.id
            }
          } else {
            const lead = await prisma.lead.create({
              data: {
                workspace_id: workspaceId,
                company_name: `Contact: ${fullName}`,
                crm_status: 'new',
                source: LeadSource.PIPELINE,
                status: 'discovered',
              },
            })
            leadId = lead.id
          }

          // Create contact
          await prisma.contact.create({
            data: {
              workspace_id: workspaceId,
              lead_id: leadId,
              first_name: firstName,
              last_name: lastName,
              full_name: fullName,
              job_title: jobTitle,
              linkedin_url: cleanLinkedinUrl,
              company_name: companyName,
              country: person.location || null,
              linkedin_search_status: 'found',
            },
          })

          return { status: 'imported' as const }
        } catch (error) {
          return {
            status: 'error' as const,
            error: error instanceof Error ? error.message : 'Erreur',
          }
        }
      })

      if (result.status === 'imported') imported++
      else if (result.status === 'duplicate') duplicates++
      else failed++

      // Update job progress
      await step.run(`progress-${i}`, async () => {
        await prisma.importJob.update({
          where: { id: jobId },
          data: {
            processed: i + 1,
            succeeded: imported,
            failed: failed + duplicates,
          },
        })
      })
    }

    // Mark job completed
    await step.run('complete', async () => {
      await prisma.importJob.update({
        where: { id: jobId },
        data: {
          status: 'completed',
          processed: maxToImport,
          succeeded: imported,
          failed: failed + duplicates,
          completed_at: new Date(),
        },
      })
    })

    return { imported, duplicates, failed }
  },
)
