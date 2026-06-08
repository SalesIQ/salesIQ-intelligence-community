import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { checkLinkedInReply } from '@/lib/unipile'
import { checkEmailReplies } from '@/lib/email'
import { markReplied } from '@/lib/cadence-send-utils'
import { requireUser } from '@/lib/auth'

export const maxDuration = 120

/**
 * Dual-auth reply-check trigger.
 *
 * - Cron mode: `Authorization: Bearer ${CRON_SECRET}` → scans all sent
 *   executions across the system (used by Inngest / external schedulers).
 * - Browser mode: valid Supabase session via `requireUser()` → scoped to the
 *   calling user's workspace + their OAuth providers. Used by the
 *   "Vérifier les réponses" button in /follow-up.
 */
export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET
  const authHeader = req.headers.get('authorization')

  let scopeUserId: string | undefined
  let scopeWorkspaceId: string | undefined

  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    // cron mode: no scoping
  } else {
    try {
      const { userId, workspaceId } = await requireUser()
      scopeUserId = userId
      scopeWorkspaceId = workspaceId
    } catch {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
  }

  try {
    const stats = { checked: 0, replies: 0 }

    // LinkedIn replies via Unipile. When scoped to a user, only look at
    // executions for cadences in that user's workspace and created by that
    // user (the unipile chat is tied to the creator's OAuth connection).
    const sentLinkedIn = await prisma.cadenceExecution.findMany({
      where: {
        status: 'sent',
        unipile_chat_id: { not: null },
        step: { channel: { in: ['linkedin_invite', 'linkedin_message'] } },
        ...(scopeUserId && scopeWorkspaceId
          ? { cadence: { workspace_id: scopeWorkspaceId, created_by: scopeUserId } }
          : {}),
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
      await new Promise((r) => setTimeout(r, 300))
    }

    // Email replies. `checkEmailReplies(userId)` already scopes to that user's
    // inbox + contacts. In cron mode (scopeUserId === undefined) it calls
    // requireUser() internally — that only works for HTTP requests with a
    // session, so in pure cron mode this part is currently a no-op. The
    // Inngest replies job handles the cron path separately.
    if (scopeUserId) {
      const emailResult = await checkEmailReplies(scopeUserId)
      stats.replies += emailResult.replies
    }

    console.log(`[cron-replies] Done: ${JSON.stringify(stats)}`)
    return NextResponse.json({ success: true, ...stats })
  } catch (error) {
    logError('cron-replies', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
