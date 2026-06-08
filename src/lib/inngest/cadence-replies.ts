import { inngest } from '@/lib/inngest'
import { prisma } from '@/lib/prisma'
import { checkLinkedInReply } from '@/lib/unipile'
import { checkEmailReplies } from '@/lib/email'
import { markReplied } from '@/lib/cadence-send-utils'

export const cadenceCheckReplies = inngest.createFunction(
  {
    id: 'cadence-check-replies',
    concurrency: { limit: 1 },
    retries: 1,
    triggers: [{ cron: '*/30 * * * *' }],
  },
  async ({ step }) => {
    // 1. Check LinkedIn replies (50 oldest sent with chat_id)
    const linkedin = await step.run('check-linkedin', async () => {
      const stats = { checked: 0, replies: 0 }

      const sentLinkedIn = await prisma.cadenceExecution.findMany({
        where: {
          status: 'sent',
          unipile_chat_id: { not: null },
          step: { channel: { in: ['linkedin_invite', 'linkedin_message'] } },
        },
        include: { step: { select: { channel: true } } },
        take: 50,
        orderBy: { sent_at: 'asc' },
      })

      for (const exec of sentLinkedIn) {
        stats.checked++
        if (exec.unipile_chat_id) {
          const result = await checkLinkedInReply(exec.unipile_chat_id)
          if (result?.replied) {
            await markReplied(exec.cadence_id, exec.contact_id, exec.id)
            stats.replies++
          }
        }
        // 300ms delay between checks
        await new Promise((r) => setTimeout(r, 300))
      }

      return stats
    })

    // 2. Check email replies via Microsoft Graph
    const email = await step.run('check-email', async () => {
      return checkEmailReplies()
    })

    return { linkedin, email }
  },
)
