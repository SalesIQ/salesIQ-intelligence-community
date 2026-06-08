import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { LeadSource } from '@prisma/client'
import { requireWorkspaceId } from '@/lib/auth'

export async function GET() {
  try {
    const workspaceId = await requireWorkspaceId()
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const count = await prisma.lead.count({
      where: {
        workspace_id: workspaceId,
        source: LeadSource.PIPELINE,
        created_at: { gte: oneDayAgo },
      },
    })
    return NextResponse.json({ count })
  } catch {
    return NextResponse.json({ count: 0 })
  }
}
