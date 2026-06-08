import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'

export async function POST(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { leadIds } = await req.json()

    if (!leadIds?.length) {
      return NextResponse.json({ error: 'Aucun lead fourni' }, { status: 400 })
    }

    const result = await prisma.lead.updateMany({
      where: { id: { in: leadIds }, workspace_id: workspaceId },
      data: { crm_status: 'new' },
    })

    return NextResponse.json({ success: true, updated: result.count })
  } catch (error) {
    logError('push-to-crm', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
