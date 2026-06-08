import { inngest } from '@/lib/inngest'
import { prisma } from '@/lib/prisma'

/**
 * Enrich contacts for a cadence: LinkedIn URL + Email (Dropcontact).
 * Processes sequentially with random delays.
 */
export const enrichCadenceContacts = inngest.createFunction(
  {
    id: 'enrich-cadence-contacts',
    concurrency: {
      limit: 1,
      key: 'event.data.workspaceId',
    },
    retries: 1,
    triggers: [{ event: 'cadence/enrich-contacts' }],
  },
  async ({ event, step }) => {
    const contactIds = event.data.contactIds as string[]
    const jobId = event.data.jobId as string
    const workspaceId = event.data.workspaceId as string
    const cadenceId = event.data.cadenceId as string | null

    // Mark job as processing
    await step.run('start-job', async () => {
      await prisma.importJob.update({
        where: { id: jobId },
        data: { status: 'processing' },
      })
    })

    let linkedinFound = 0
    let emailFound = 0
    let processed = 0

    for (let i = 0; i < contactIds.length; i++) {
      const contactId = contactIds[i]

      // Random delay (0-0.5s)
      if (i > 0) {
        const delay = Math.floor(Math.random() * 500)
        await step.sleep(`delay-${i}`, `${delay}ms`)
      }

      const result = await step.run(`enrich-${i}-${contactId}`, async () => {
        try {
          const contact = await prisma.contact.findUnique({
            where: { id: contactId },
            select: {
              id: true,
              first_name: true,
              last_name: true,
              full_name: true,
              company_name: true,
              linkedin_url: true,
              email: true,
              direct_email: true,
              phone: true,
              job_title: true,
              lead: {
                select: {
                  id: true,
                  domain: true,
                  country: true,
                  linkedin_company: true,
                  global_company: {
                    select: {
                      siren: true,
                      siret: true,
                      linkedinUrl: true,
                      country: true,
                      domain: true,
                    },
                  },
                },
              },
            },
          })

          if (!contact) return { linkedin: false, email: false }

          let linkedinResult = false
          let emailResult = false

          // Step 1: Find LinkedIn URL if missing
          if (!contact.linkedin_url) {
            const firstName = contact.first_name || ''
            const lastName = contact.last_name || ''
            const companyName = contact.company_name || ''

            if (firstName && lastName && companyName) {
              try {
                const { searchLinkedInProfile } = await import('@/lib/unipile')
                const fullName = `${firstName} ${lastName}`
                const linkedinData = await searchLinkedInProfile(fullName, companyName)
                if (linkedinData.url) {
                  await prisma.contact.update({
                    where: { id: contactId },
                    data: {
                      linkedin_url: linkedinData.url,
                      linkedin_search_status: 'found',
                      ...(linkedinData.role && !contact.job_title
                        ? { job_title: linkedinData.role }
                        : {}),
                    },
                  })
                  linkedinResult = true
                }
              } catch {
                /* continue */
              }
            }
          } else {
            linkedinResult = true // already has LinkedIn
          }

          // Step 2: Find email via Dropcontact if missing
          if (!contact.direct_email && !contact.email) {
            const firstName = contact.first_name || ''
            const lastName = contact.last_name || ''
            const companyName = contact.company_name || ''

            if (firstName && lastName && companyName) {
              try {
                const { dropcontactEnrich } = await import('@/lib/dropcontact')
                const leadDomain = contact.lead?.domain
                const gc = contact.lead?.global_company

                const dcResult = await dropcontactEnrich(
                  {
                    firstName,
                    lastName,
                    companyName,
                    email: contact.email,
                    linkedin: contact.linkedin_url,
                    website:
                      leadDomain || gc?.domain ? `https://${leadDomain || gc?.domain}` : undefined,
                    jobTitle: contact.job_title,
                    companyLinkedin: contact.lead?.linkedin_company || gc?.linkedinUrl,
                    siren: gc?.siren,
                    siret: gc?.siret,
                  },
                  workspaceId,
                )

                if (dcResult?.email) {
                  await prisma.contact.update({
                    where: { id: contactId },
                    data: { direct_email: dcResult.email },
                  })
                  emailResult = true

                  // Bonus: save phone if found
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  const phoneUpdates: Record<string, any> = {}
                  if (dcResult.phone && !contact.phone) phoneUpdates.phone = dcResult.phone
                  if (Object.keys(phoneUpdates).length > 0) {
                    await prisma.contact.update({ where: { id: contactId }, data: phoneUpdates })
                  }
                }
              } catch {
                /* continue */
              }
            }
          } else {
            emailResult = true // already has email
          }

          return { linkedin: linkedinResult, email: emailResult }
        } catch {
          return { linkedin: false, email: false }
        }
      })

      if (result.linkedin) linkedinFound++
      if (result.email) emailFound++
      processed++

      // Update job progress
      await step.run(`progress-${i}`, async () => {
        await prisma.importJob.update({
          where: { id: jobId },
          data: {
            processed,
            succeeded: linkedinFound + emailFound,
            // Store enrichment details in error_message as JSON (hack but works)
            error_message: JSON.stringify({ linkedinFound, emailFound }),
          },
        })
      })
    }

    // Mark job completed + update cadence status to draft
    await step.run('complete', async () => {
      await prisma.importJob.update({
        where: { id: jobId },
        data: {
          status: 'completed',
          processed: contactIds.length,
          succeeded: linkedinFound + emailFound,
          error_message: JSON.stringify({ linkedinFound, emailFound }),
          completed_at: new Date(),
        },
      })

      // Move cadence from 'enriching' to 'draft'
      if (cadenceId) {
        await prisma.cadence.update({
          where: { id: cadenceId },
          data: { status: 'draft' },
        })
      }
    })

    return { processed: contactIds.length, linkedinFound, emailFound }
  },
)
