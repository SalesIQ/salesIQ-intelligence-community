// ============================================
// Cleanup script: unmerge GlobalCompany entries that were wrongly deduplicated
// because the scraper captured a platform domain (doctolib.fr, linkedin.com,
// etc.) instead of the actual company domain.
//
// Strategy:
//   1. Find every lead whose `domain` is a platform domain AND whose name
//      does not match the platform owner → strip `lead.domain` and detach
//      from `global_company_id`.
//   2. Delete every GlobalCompany whose `domain` is a platform domain and
//      whose name does not match the platform owner. These are bogus merges.
//   3. Re-run the backfill for leads whose `global_company_id` is now null.
//      They'll re-match on name+country or create fresh individual globals.
//
// Idempotent, safe to re-run.
// ============================================

import { prisma } from '../src/lib/prisma'
import { isPlatformDomain, listPlatformDomains } from '../src/lib/global-companies/platform-domains'
import { backfillFromLeads } from '../src/lib/global-companies/backfill-from-leads'

async function main() {
  const platforms = listPlatformDomains()
  console.log(`[Cleanup] ${platforms.length} platform domains blocklisted`)

  // ── Step 1: scrub leads ────────────────────────────────────────────────────
  const leadsWithPlatformDomain = await prisma.lead.findMany({
    where: { domain: { in: platforms } },
    select: { id: true, company_name: true, domain: true, global_company_id: true },
  })

  let leadsScrubbed = 0
  for (const lead of leadsWithPlatformDomain) {
    if (!isPlatformDomain(lead.domain, lead.company_name)) {
      // Legit owner (e.g. the Doctolib company itself) — leave it alone.
      continue
    }
    await prisma.lead.update({
      where: { id: lead.id },
      data: { domain: null, global_company_id: null },
    })
    leadsScrubbed++
  }
  console.log(`[Cleanup] Leads scrubbed (domain + global_company_id nullified): ${leadsScrubbed}`)

  // ── Step 2: delete bogus globals ───────────────────────────────────────────
  const bogusGlobals = await prisma.globalCompany.findMany({
    where: { domain: { in: platforms } },
    select: { id: true, name: true, domain: true, _count: { select: { leads: true } } },
  })

  let globalsDeleted = 0
  for (const g of bogusGlobals) {
    if (!isPlatformDomain(g.domain, g.name)) continue
    // At this point all leads should have been detached in step 1. Any remaining
    // leads (count > 0) means they had a different domain but were linked to
    // this global for another reason — skip to be safe.
    if (g._count.leads > 0) {
      console.warn(
        `[Cleanup] SKIP global ${g.name} (${g.domain}) — still has ${g._count.leads} lead(s)`,
      )
      continue
    }
    await prisma.globalCompany.delete({ where: { id: g.id } })
    globalsDeleted++
  }
  console.log(`[Cleanup] Bogus globals deleted: ${globalsDeleted}`)

  // ── Step 3: re-run backfill for orphan leads ──────────────────────────────
  const orphanCount = await prisma.lead.count({ where: { global_company_id: null } })
  console.log(`[Cleanup] Orphan leads to re-backfill: ${orphanCount}`)

  if (orphanCount > 0) {
    console.log('[Cleanup] Running backfill...')
    const result = await backfillFromLeads()
    console.log('[Cleanup] Backfill result:', JSON.stringify(result, null, 2))
  }

  // ── Final verification ─────────────────────────────────────────────────────
  const finalTotal = await prisma.globalCompany.count()
  const finalLinked = await prisma.lead.count({ where: { global_company_id: { not: null } } })
  const finalUnlinked = await prisma.lead.count({ where: { global_company_id: null } })
  const remainingPlatform = await prisma.globalCompany.count({
    where: { domain: { in: platforms } },
  })

  console.log(`\n[Cleanup] ═══ FINAL ═══`)
  console.log(`  global_companies total  : ${finalTotal}`)
  console.log(`  leads linked            : ${finalLinked}`)
  console.log(`  leads unlinked          : ${finalUnlinked}`)
  console.log(`  globals w/ platform dom : ${remainingPlatform}`)

  await prisma.$disconnect()
}

main().catch((e) => {
  console.error('[Cleanup] Fatal:', e)
  process.exit(1)
})
