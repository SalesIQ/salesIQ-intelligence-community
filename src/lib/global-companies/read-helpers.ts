// ============================================
// Unified firmographic read helper.
//
// During the migration from duplicated Lead fields to the shared
// GlobalCompany table, UI components and API routes should read
// firmographic data through this helper instead of directly from
// the Lead record. It transparently falls back to the lead's own
// fields when global_company is null or partial, so the migration
// can proceed incrementally without breaking anything.
//
// Usage:
//   const lead = await prisma.lead.findFirst({
//     where: { id },
//     include: { global_company: true },
//   })
//   const firm = getFirmographics(lead)
//   // → firm.company_name, firm.domain, firm.industry, etc.
//
// Once 100% of reads go through this helper and all Leads are linked
// to a GlobalCompany, the helper can be simplified to read ONLY from
// global_company, and the duplicated Lead columns can be dropped.
// ============================================

/**
 * Minimal shape of a lead with an optional global_company relation.
 * Works with both full Prisma Lead objects and slimmed-down selects,
 * as long as the fields we need are present.
 */
export interface LeadWithOptionalGC {
  company_name: string
  domain?: string | null
  industry?: string | null
  country?: string | null
  employee_count?: number | null
  phone?: string | null
  address?: string | null
  linkedin_company?: string | null
  linkedin_company_id?: string | null
  founded_year?: string | null
  global_company?: {
    name: string
    domain: string | null
    industry: string | null
    country: string
    employeeCount: number | null
    employeeRange: string | null
    phone: string | null
    address: string | null
    linkedinUrl: string | null
    foundedYear: number | null
    description: string | null
    logoUrl: string | null
    websiteUrl: string | null
    legalName: string | null
    city: string | null
    region: string | null
  } | null
}

/**
 * Unified firmographic view — prefers GlobalCompany, falls back to Lead.
 * All fields are in Lead's snake_case convention so existing UI code
 * needs minimal changes (just s/lead.domain/firm.domain/).
 */
export interface LeadFirmographicView {
  company_name: string
  domain: string | null
  industry: string | null
  country: string | null
  employee_count: number | null
  employee_range: string | null
  phone: string | null
  address: string | null
  linkedin_company: string | null
  founded_year: string | null
  description: string | null
  logo_url: string | null
  website_url: string | null
  legal_name: string | null
  city: string | null
  region: string | null
}

/**
 * Get a unified firmographic view from a lead with optional global_company.
 * GlobalCompany fields take precedence (they're the source of truth),
 * with fallback to the Lead's own fields for backwards compatibility.
 */
export function getFirmographics(lead: LeadWithOptionalGC): LeadFirmographicView {
  const gc = lead.global_company

  return {
    company_name: gc?.name ?? lead.company_name,
    domain: gc?.domain ?? lead.domain ?? null,
    industry: gc?.industry ?? lead.industry ?? null,
    country: gc?.country && gc.country !== 'UNKNOWN' ? gc.country : (lead.country ?? null),
    employee_count: gc?.employeeCount ?? lead.employee_count ?? null,
    employee_range: gc?.employeeRange ?? null,
    phone: gc?.phone ?? lead.phone ?? null,
    address: gc?.address ?? lead.address ?? null,
    linkedin_company: gc?.linkedinUrl ?? lead.linkedin_company ?? null,
    founded_year: gc?.foundedYear ? String(gc.foundedYear) : (lead.founded_year ?? null),
    description: gc?.description ?? null,
    logo_url: gc?.logoUrl ?? null,
    website_url: gc?.websiteUrl ?? null,
    legal_name: gc?.legalName ?? null,
    city: gc?.city ?? null,
    region: gc?.region ?? null,
  }
}
