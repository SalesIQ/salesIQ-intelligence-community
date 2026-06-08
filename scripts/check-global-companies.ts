import { prisma } from '../src/lib/prisma'
import { isPlatformDomain, listPlatformDomains } from '../src/lib/global-companies/platform-domains'

async function main() {
  const total = await prisma.globalCompany.count()
  const linked = await prisma.lead.count({ where: { global_company_id: { not: null } } })
  const unlinked = await prisma.lead.count({ where: { global_company_id: null } })

  // Inspect any remaining globals with a platform domain
  const platforms = listPlatformDomains()
  const platformGlobals = await prisma.globalCompany.findMany({
    where: { domain: { in: platforms } },
    include: { _count: { select: { leads: true } } },
  })

  // Find globals shared by > 1 lead (dedup still working)
  const all = await prisma.globalCompany.findMany({
    include: { _count: { select: { leads: true } } },
  })
  const shared = all
    .filter((g) => g._count.leads > 1)
    .sort((a, b) => b._count.leads - a._count.leads)

  console.log(`global_companies total : ${total}`)
  console.log(`leads linked           : ${linked} / ${linked + unlinked}`)
  console.log(`shared globals (>1 lead): ${shared.length}`)

  if (shared.length > 0) {
    console.log('\nTop shared:')
    shared.slice(0, 10).forEach((g) => {
      console.log(`  ${g.name} → ${g._count.leads} leads (domain=${g.domain})`)
    })
  }

  console.log(`\nPlatform-domain globals remaining: ${platformGlobals.length}`)
  for (const g of platformGlobals) {
    const isBogus = isPlatformDomain(g.domain, g.name)
    console.log(`  ${isBogus ? '❌' : '✅'} ${g.name} (${g.domain}) — ${g._count.leads} lead(s)`)
  }

  await prisma.$disconnect()
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
