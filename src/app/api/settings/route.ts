import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'

export async function GET() {
  try {
    const workspaceId = await requireWorkspaceId()
    const workspace = await prisma.workspace.findUnique({ where: { id: workspaceId } })
    return NextResponse.json({
      name: workspace?.name ?? process.env.DEFAULT_WORKSPACE_NAME ?? 'Mon workspace',
      anthropicConnected: !!process.env.ANTHROPIC_API_KEY,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const { name } = (await req.json()) as { name?: string }
    if (!name?.trim()) {
      return NextResponse.json({ error: 'Nom requis' }, { status: 400 })
    }
    const workspaceId = await requireWorkspaceId()
    await prisma.workspace.update({ where: { id: workspaceId }, data: { name: name.trim() } })
    return NextResponse.json({ success: true })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
