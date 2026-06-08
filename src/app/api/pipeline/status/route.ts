import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'

export async function GET() {
  try {
    const workspaceId = await requireWorkspaceId()
    const last = await prisma.pipelineRun.findFirst({
      where: { workspace_id: workspaceId },
      orderBy: { started_at: 'desc' },
    })
    return NextResponse.json({ run: last })
  } catch {
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
