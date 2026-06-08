import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import { LeadSource } from '@prisma/client'
import { logError } from '@/lib/logger'

/**
 * POST /api/global-companies/[companyId]/add-to-pipeline
 *
 * Creates a Lead in the current workspace linked to an existing GlobalCompany.
 * Used by the global company detail page (/companies/[id]) when the user
 * wants to start tracking this company in their CRM.
 *
 * If a lead already exists in the workspace for this global company, returns
 * the existing lead instead of creating a duplicate.
 *
 * Unlike /api/crm/companies (POST), this endpoint does NOT run upsertGlobalCompany
 * — we already know the GlobalCompany id and just need to create a Lead that
 * mirrors its firmographic fields.
 */
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ companyId: string }> },
) {
  try {
    const { userId, workspaceId } = await requireUser()
    const { companyId } = await params

    const gc = await prisma.globalCompany.findUnique({
      where: { id: companyId },
    })

    if (!gc) {
      return NextResponse.json({ success: false, error: 'Entreprise introuvable' }, { status: 404 })
    }

    // Dedup: if this workspace already has a lead for this global company, return it.
    const existing = await prisma.lead.findFirst({
      where: { workspace_id: workspaceId, global_company_id: gc.id },
      select: { id: true },
    })
    if (existing) {
      return NextResponse.json({ success: true, leadId: existing.id, alreadyExisted: true })
    }

    const lead = await prisma.lead.create({
      data: {
        workspace_id: workspaceId,
        global_company_id: gc.id,
        // Mirror firmographic fields from the GC so the lead detail page shows
        // the full picture immediately (see seeding rationale in 18.6b).
        company_name: gc.name,
        domain: gc.domain,
        industry: gc.industry,
        country: gc.country !== 'UNKNOWN' ? gc.country : null,
        employee_count: gc.employeeCount,
        address: gc.address,
        phone: gc.phone,
        linkedin_company: gc.linkedinUrl,
        founded_year: gc.foundedYear ? String(gc.foundedYear) : null,
        source: LeadSource.DISCOVERY,
        status: 'discovered',
        crm_status: 'new',
        owner_id: userId,
      },
      select: { id: true },
    })

    return NextResponse.json({ success: true, leadId: lead.id, alreadyExisted: false })
  } catch (error) {
    logError('global-companies-add-to-pipeline', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
