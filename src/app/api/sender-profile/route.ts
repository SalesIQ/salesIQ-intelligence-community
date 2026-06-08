import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'

export async function GET() {
  try {
    const workspaceId = await requireWorkspaceId()
    let profile = await prisma.workspaceProfile.findFirst({ where: { workspace_id: workspaceId } })
    if (!profile) {
      profile = await prisma.workspaceProfile.create({ data: { workspace_id: workspaceId } })
    }
    return NextResponse.json({ profile })
  } catch (error) {
    logError('sender-profile-get', error)
    return NextResponse.json(
      { profile: null, error: error instanceof Error ? error.message : 'Erreur' },
      { status: 500 },
    )
  }
}

export async function POST(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const body = await req.json()
    const profile = await prisma.workspaceProfile.upsert({
      where: { workspace_id: workspaceId },
      update: {
        company_name: body.company_name ?? undefined,
        website: body.website ?? undefined,
        description: body.description ?? undefined,
        value_prop: body.value_prop ?? undefined,
        target_icp: body.target_icp ?? undefined,
        tone: body.tone ?? undefined,
        default_language: body.default_language ?? undefined,
        signature: body.signature ?? undefined,
        avoid_words: body.avoid_words ?? undefined,
        prospect_signals:
          body.prospect_signals !== undefined
            ? typeof body.prospect_signals === 'string'
              ? body.prospect_signals
              : JSON.stringify(body.prospect_signals)
            : undefined,
      },
      create: { workspace_id: workspaceId, ...body },
    })
    return NextResponse.json({ profile })
  } catch (error) {
    logError('sender-profile-post', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erreur' },
      { status: 500 },
    )
  }
}
