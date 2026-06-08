import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'

// GET — get cadence with steps, contacts, and executions
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const workspaceId = await requireWorkspaceId()
    const cadence = await prisma.cadence.findFirst({
      where: { id, workspace_id: workspaceId },
      include: {
        steps: { orderBy: { step_number: 'asc' } },
        contacts: {
          include: {
            contact: {
              include: {
                lead: {
                  select: {
                    id: true,
                    company_name: true,
                    industry: true,
                    ai_summary: true,
                    ai_reason: true,
                    signals: { select: { type: true, title: true, description: true } },
                  },
                },
              },
            },
          },
        },
        executions: {
          orderBy: { scheduled_at: 'asc' },
        },
      },
    })

    if (!cadence) {
      return NextResponse.json({ success: false, error: 'Cadence introuvable' }, { status: 404 })
    }

    return NextResponse.json({ success: true, cadence })
  } catch (error) {
    logError('cadence-get', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}

// PATCH — pause / resume / stop a cadence
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const workspaceId = await requireWorkspaceId()
    const { action } = await req.json()

    const cadence = await prisma.cadence.findFirst({ where: { id, workspace_id: workspaceId } })
    if (!cadence) {
      return NextResponse.json({ success: false, error: 'Cadence introuvable' }, { status: 404 })
    }

    if (action === 'pause' && cadence.status === 'active') {
      await prisma.cadence.update({ where: { id }, data: { status: 'paused' } })
      return NextResponse.json({ success: true, status: 'paused' })
    }

    if (action === 'resume' && cadence.status === 'paused') {
      await prisma.cadence.update({ where: { id }, data: { status: 'active' } })
      return NextResponse.json({ success: true, status: 'active' })
    }

    if (action === 'stop') {
      // Skip all remaining scheduled executions
      await prisma.cadenceExecution.updateMany({
        where: { cadence_id: id, status: 'scheduled' },
        data: { status: 'skipped' },
      })
      await prisma.cadence.update({ where: { id }, data: { status: 'completed' } })
      return NextResponse.json({ success: true, status: 'completed' })
    }

    return NextResponse.json({ success: false, error: 'Action invalide' }, { status: 400 })
  } catch (error) {
    logError('cadence-patch', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}

// DELETE — delete a cadence
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const workspaceId = await requireWorkspaceId()
    const cadence = await prisma.cadence.findFirst({ where: { id, workspace_id: workspaceId } })
    if (!cadence) {
      return NextResponse.json({ success: false, error: 'Cadence introuvable' }, { status: 404 })
    }
    await prisma.cadence.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    logError('cadence-delete', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
