import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { logError } from '@/lib/logger'

/**
 * GET — Get all messages (emails + LinkedIn) for a lead's contacts.
 * Returns messages sorted by date, most recent first.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireWorkspaceId()
    const { id } = await params

    const messages = await prisma.message.findMany({
      where: { lead_id: id },
      include: {
        contact: {
          select: { id: true, full_name: true, email: true, linkedin_url: true },
        },
      },
      orderBy: { created_at: 'desc' },
      take: 100,
    })

    return NextResponse.json({ success: true, messages })
  } catch (error) {
    logError('lead-messages', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
