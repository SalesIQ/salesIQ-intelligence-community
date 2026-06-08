import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { findOwnerFromLegalNotice } from '@/lib/legal-notice-search'
import { logError } from '@/lib/logger'
import { getFirmographics } from '@/lib/global-companies/read-helpers'

/**
 * POST — Find the owner/director of a company via legal notice page.
 * Used for Google Maps leads that don't have LinkedIn profiles.
 * Cost: ~$0.002 (2 Haiku calls + 2 HTTP fetches)
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { id } = await params

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    const lead = await prisma.lead.findFirst({
      where: { id, workspace_id: workspaceId },
      include: { global_company: true },
    })

    if (!lead) {
      return NextResponse.json({ success: false, error: 'Lead introuvable' }, { status: 404 })
    }

    const firm = getFirmographics(lead)

    if (!firm.domain) {
      return NextResponse.json(
        { success: false, error: 'Pas de site web disponible pour cette entreprise' },
        { status: 400 },
      )
    }

    const result = await findOwnerFromLegalNotice(firm.domain, firm.company_name, workspaceId)

    if (!result || !result.fullName) {
      return NextResponse.json({
        success: true,
        found: false,
        message: 'Aucun dirigeant trouvé dans les mentions légales',
      })
    }

    // Check duplicate
    const existing = await prisma.contact.findFirst({
      where: { lead_id: id, full_name: result.fullName },
    })

    if (existing) {
      return NextResponse.json({ success: true, found: true, duplicate: true, contact: existing })
    }

    // Create contact
    const parts = result.fullName.trim().split(' ')
    const firstName = parts[0] || ''
    const lastName = parts.slice(1).join(' ') || ''

    const contact = await prisma.contact.create({
      data: {
        lead_id: id,
        workspace_id: lead.workspace_id,
        first_name: firstName,
        last_name: lastName,
        full_name: result.fullName,
        job_title: result.jobTitle,
        email: lead.email || null,
        phone: firm.phone || null,
        linkedin_url: null,
        company_name: firm.company_name,
        linkedin_search_status: 'not_applicable',
      },
    })

    return NextResponse.json({
      success: true,
      found: true,
      contact,
      siret: result.siret || null,
    })
  } catch (error) {
    logError('find-owner', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
