import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { logError } from '@/lib/logger'
import { syncLeadEnrichment } from '@/lib/global-companies/lead-sync'
import { normalizeIndustry, normalizeCountry } from '@/lib/normalization'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { id } = await params
    const lead = await prisma.lead.findFirst({
      where: { id, workspace_id: workspaceId },
      include: { global_company: true },
    })
    if (!lead) return NextResponse.json({ error: 'Lead introuvable' }, { status: 404 })
    return NextResponse.json({ lead })
  } catch (error) {
    logError('lead-get', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { id } = await params
    const body = await req.json()

    const lead = await prisma.lead.findFirst({
      where: { id, workspace_id: workspaceId },
    })
    if (!lead) {
      return NextResponse.json({ error: 'Lead introuvable' }, { status: 404 })
    }

    // Sync to GlobalCompany so manual edits benefit all workspaces.
    const newFields: Record<string, string | undefined> = {}
    if (body.phone !== undefined) newFields.phone = body.phone
    if (body.domain !== undefined) newFields.domain = body.domain
    if (body.email !== undefined) newFields.email = body.email
    if (body.address !== undefined) newFields.address = body.address
    if (body.industry !== undefined)
      newFields.industry = normalizeIndustry(body.industry) ?? body.industry ?? undefined
    if (body.country !== undefined)
      newFields.country = normalizeCountry(body.country) ?? body.country ?? undefined

    // Owner assignment (direct update, not synced to GlobalCompany)
    if (body.owner_id !== undefined) {
      await prisma.lead.update({
        where: { id },
        data: { owner_id: body.owner_id || null },
      })
    }

    await syncLeadEnrichment({
      leadId: id,
      newFields,
      source: 'USER_INPUT',
    })

    const updated = await prisma.lead.findUnique({ where: { id } })

    return NextResponse.json({ success: true, lead: updated })
  } catch (error) {
    logError('lead-patch', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
