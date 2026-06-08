import { prisma } from '@/lib/prisma'

interface MatchResult {
  id: string
  name: string
  domain: string | null
}

/**
 * Match a company name against the GlobalCompany table.
 * Uses a 3-step cascade: exact → contains → fuzzy (pg_trgm).
 * Returns the best match or null.
 */
export async function matchCompany(companyName: string): Promise<MatchResult | null> {
  if (!companyName || companyName.length < 2) return null

  const cleaned = companyName.trim()

  // Step 1 — Exact match (fastest)
  const exact = await prisma.globalCompany.findFirst({
    where: {
      name: { equals: cleaned, mode: 'insensitive' },
      status: 'ACTIVE',
    },
    select: { id: true, name: true, domain: true },
  })

  if (exact) {
    console.log(`[Matcher] Exact match: "${cleaned}" → "${exact.name}"`)
    return exact
  }

  // Step 2 — Contains match (if exact fails)
  const contains = await prisma.globalCompany.findFirst({
    where: {
      name: { contains: cleaned, mode: 'insensitive' },
      status: 'ACTIVE',
    },
    orderBy: { name: 'asc' }, // Prefer shortest match (most precise)
    select: { id: true, name: true, domain: true },
  })

  if (contains) {
    console.log(`[Matcher] Contains match: "${cleaned}" → "${contains.name}"`)
    return contains
  }

  // Step 3 — Fuzzy match with pg_trgm (if contains fails)
  try {
    const fuzzy = await prisma.$queryRaw<MatchResult[]>`
      SELECT id, name, domain
      FROM "global_companies"
      WHERE similarity(name, ${cleaned}) > 0.4
        AND status = 'ACTIVE'
      ORDER BY similarity(name, ${cleaned}) DESC
      LIMIT 1
    `

    if (fuzzy.length > 0) {
      console.log(`[Matcher] Fuzzy match: "${cleaned}" → "${fuzzy[0].name}"`)
      return fuzzy[0]
    }
  } catch (error) {
    // pg_trgm extension might not be installed yet — skip silently
    console.log(
      `[Matcher] Fuzzy match skipped (pg_trgm not available): ${error instanceof Error ? error.message : 'unknown'}`,
    )
  }

  console.log(`[Matcher] No match found for "${cleaned}"`)
  return null
}
