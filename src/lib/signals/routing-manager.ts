import { prisma } from '@/lib/prisma'
import type { DetectedSignalType } from '@prisma/client'

/**
 * Rebuild the SignalRouting table for a specific workspace.
 * Called when a client:
 *   - Adds/removes a company from their pipeline
 *   - Creates/modifies/deletes a SignalRule
 *
 * The routing table is a pre-calculated cache that enables instant lookups:
 * "Company X got funding — which workspaces care?" → 1 SQL query, < 1ms.
 */
export async function rebuildRoutingForWorkspace(
  workspaceId: string,
): Promise<{ entries: number }> {
  // 1. Get all active SURVEILLANCE rules for this workspace
  const rules = await prisma.signalRule.findMany({
    where: {
      workspaceId,
      isActive: true,
      mode: 'SURVEILLANCE',
    },
    select: { signalType: true },
  })

  const activeSignalTypes = [...new Set(rules.map((r) => r.signalType))]

  if (activeSignalTypes.length === 0) {
    // No active surveillance rules — clear routing entries
    await prisma.signalRouting.deleteMany({ where: { workspaceId } })
    console.log(`[Routing] ${workspaceId}: cleared (no active surveillance rules)`)
    return { entries: 0 }
  }

  // 2. Get all leads in this workspace's pipeline (has crm_status).
  const leads = await prisma.lead.findMany({
    where: {
      workspace_id: workspaceId,
      crm_status: { not: null },
    },
    select: { company_name: true, domain: true },
  })

  // 3. Batch-match leads to GlobalCompany.
  // Collect all domains and names once, then 2 queries instead of 2×N.
  const domains = [...new Set(leads.map((l) => l.domain).filter((d): d is string => !!d))]
  const names = [...new Set(leads.map((l) => l.company_name).filter((n): n is string => !!n))]

  const companiesByDomain = new Map<string, string>()
  const companiesByName = new Map<string, string>()

  if (domains.length > 0) {
    const rows = await prisma.globalCompany.findMany({
      where: { domain: { in: domains }, status: 'ACTIVE' },
      select: { id: true, domain: true },
    })
    for (const row of rows) {
      if (row.domain) companiesByDomain.set(row.domain, row.id)
    }
  }

  if (names.length > 0) {
    const rows = await prisma.globalCompany.findMany({
      where: { name: { in: names }, status: 'ACTIVE' },
      select: { id: true, name: true },
    })
    for (const row of rows) {
      // Case-insensitive lookup: lowercase the name as the map key.
      companiesByName.set(row.name.toLowerCase(), row.id)
    }
  }

  // Resolve each lead to a globalCompanyId: domain first, then name fallback.
  const globalCompanyIds: string[] = []
  for (const lead of leads) {
    let id: string | undefined
    if (lead.domain) id = companiesByDomain.get(lead.domain)
    if (!id && lead.company_name) id = companiesByName.get(lead.company_name.toLowerCase())
    if (id) globalCompanyIds.push(id)
  }

  const uniqueCompanyIds = [...new Set(globalCompanyIds)]

  // 4. Atomic swap: delete old entries + insert new ones in one transaction.
  // Prevents a race window where the workspace would receive no signals.
  await prisma.$transaction([
    prisma.signalRouting.deleteMany({ where: { workspaceId } }),
    ...(uniqueCompanyIds.length > 0
      ? [
          prisma.signalRouting.createMany({
            data: uniqueCompanyIds.map((globalCompanyId) => ({
              globalCompanyId,
              workspaceId,
              signalTypes: activeSignalTypes,
            })),
            skipDuplicates: true,
          }),
        ]
      : []),
  ])

  console.log(
    `[Routing] ${workspaceId}: ${uniqueCompanyIds.length} companies × ${activeSignalTypes.length} signal types`,
  )
  return { entries: uniqueCompanyIds.length }
}

/**
 * Find all workspaces interested in a signal for a specific company.
 * One SQL query, < 1ms even with 100,000 workspaces.
 */
export async function getInterestedWorkspaces(
  globalCompanyId: string,
  signalType: DetectedSignalType,
): Promise<string[]> {
  const routings = await prisma.signalRouting.findMany({
    where: {
      globalCompanyId,
      signalTypes: { has: signalType },
    },
    select: { workspaceId: true },
  })

  return routings.map((r) => r.workspaceId)
}

/**
 * Full rebuild of the routing table for all workspaces.
 * Use only for migrations or resets.
 */
export async function rebuildAllRouting(): Promise<{ workspaces: number; totalEntries: number }> {
  const workspaces = await prisma.workspace.findMany({
    where: { is_active: true },
    select: { id: true },
  })

  let totalEntries = 0
  for (const ws of workspaces) {
    const result = await rebuildRoutingForWorkspace(ws.id)
    totalEntries += result.entries
  }

  console.log(
    `[Routing] Full rebuild: ${workspaces.length} workspaces, ${totalEntries} total entries`,
  )
  return { workspaces: workspaces.length, totalEntries }
}
