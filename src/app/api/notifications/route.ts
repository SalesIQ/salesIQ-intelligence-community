import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'

// GET — fetch recent notifications + unread count
export async function GET() {
  try {
    const workspaceId = await requireWorkspaceId()

    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { workspace_id: workspaceId },
        orderBy: { created_at: 'desc' },
        take: 20,
      }),
      prisma.notification.count({
        where: { workspace_id: workspaceId, is_read: false },
      }),
    ])

    return NextResponse.json({ notifications, unreadCount })
  } catch {
    return NextResponse.json({ notifications: [], unreadCount: 0 }, { status: 500 })
  }
}

// PATCH — mark notifications as read
export async function PATCH(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { ids } = await req.json()

    if (ids === 'all') {
      await prisma.notification.updateMany({
        where: { workspace_id: workspaceId, is_read: false },
        data: { is_read: true },
      })
    } else if (Array.isArray(ids)) {
      await prisma.notification.updateMany({
        where: { id: { in: ids }, workspace_id: workspaceId },
        data: { is_read: true },
      })
    }

    return NextResponse.json({ success: true })
  } catch {
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
