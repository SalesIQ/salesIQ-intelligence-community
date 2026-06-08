import { prisma } from './prisma'

interface CreateNotificationParams {
  workspaceId: string
  type: 'reply_received' | 'enrichment_done' | 'deal_created' | 'cadence_completed'
  title: string
  message?: string
  href?: string
}

export async function createNotification({
  workspaceId,
  type,
  title,
  message,
  href,
}: CreateNotificationParams) {
  try {
    await prisma.notification.create({
      data: { workspace_id: workspaceId, type, title, message, href },
    })
  } catch {
    // Never fail the parent operation because of a notification
    console.error('[notifications] Failed to create notification:', title)
  }
}
