import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'

export async function GET() {
  try {
    const workspaceId = await requireWorkspaceId()
    const leads = await prisma.lead.findMany({
      where: { workspace_id: workspaceId },
      orderBy: { company_name: 'asc' },
      select: { id: true, company_name: true },
      take: 200,
    })
    return NextResponse.json({ leads })
  } catch {
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
