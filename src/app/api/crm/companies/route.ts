import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { LeadSource } from '@prisma/client'
import { logError } from '@/lib/logger'
import { requireUser } from '@/lib/auth'
import { prepareLeadWithGlobalCompany } from '@/lib/global-companies/lead-sync'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()

    if (!body.company_name?.trim()) {
      return NextResponse.json({ error: "Le nom de l'entreprise est requis" }, { status: 400 })
    }

    const { userId, workspaceId } = await requireUser()

    let employeeCount: number | null = null
    if (body.employee_count) {
      const parsed = parseInt(String(body.employee_count).replace(/[^0-9]/g, ''))
      if (!isNaN(parsed)) employeeCount = parsed
    }

    const firmographics = {
      company_name: body.company_name.trim(),
      domain: body.domain?.trim() || null,
      industry: body.industry?.trim() || null,
      country: body.country?.trim() || null,
      employee_count: employeeCount,
      linkedin_company: body.linkedin_company?.trim() || null,
    }

    // Upsert into global_companies with USER_INPUT source (confidence 5).
    // seededFields fills in any firmographic data already known in the shared
    // GlobalCompany table so the lead isn't created blank.
    const { global_company_id, seededFields } = await prepareLeadWithGlobalCompany(
      firmographics,
      'USER_INPUT',
    )

    const lead = await prisma.lead.create({
      data: {
        workspace_id: workspaceId,
        ...seededFields,
        ...firmographics,
        global_company_id,
        crm_status: 'new',
        source: LeadSource.CRM,
        status: 'discovered',
        owner_id: userId,
      },
    })

    return NextResponse.json({ success: true, lead })
  } catch (error) {
    logError('crm-companies-create', error)
    const message = error instanceof Error ? error.message : 'Erreur serveur'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
