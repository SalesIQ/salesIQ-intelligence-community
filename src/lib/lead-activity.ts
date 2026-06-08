/**
 * Centralized lead activity logging.
 *
 * Every action on a lead (email sent, LinkedIn message, enrichment, etc.)
 * should go through this function to ensure consistent logging in LeadAction.
 */

import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'

export type LeadActionType =
  | 'EMAIL_SENT'
  | 'EMAIL_RECEIVED'
  | 'EMAIL_OPENED'
  | 'EMAIL_REPLIED'
  | 'LINKEDIN_INVITE_SENT'
  | 'LINKEDIN_MESSAGE_SENT'
  | 'LINKEDIN_REPLY_RECEIVED'
  | 'LINKEDIN_CONNECTED'
  | 'CALL_MADE'
  | 'NOTE_ADDED'
  | 'STATUS_CHANGED'
  | 'GENERATED_MESSAGE'
  | 'CONTACT_ENRICHED'
  | 'ANALYZED'

interface LogActivityInput {
  leadId: string
  contactId?: string | null
  userId?: string | null
  type: LeadActionType
  title: string
  description?: string | null
  metadata?: Record<string, unknown>
}

/**
 * Log an activity on a lead. Fire-and-forget — never throws.
 */
export async function logLeadActivity(input: LogActivityInput): Promise<void> {
  try {
    await prisma.leadAction.create({
      data: {
        lead_id: input.leadId,
        contact_id: input.contactId || null,
        user_id: input.userId || null,
        type: input.type,
        title: input.title,
        description: input.description || null,
        metadata: input.metadata ? (input.metadata as Prisma.InputJsonValue) : undefined,
      },
    })
  } catch (error) {
    console.error('[lead-activity] Failed to log:', error instanceof Error ? error.message : error)
  }
}
