import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'

let _prisma: PrismaClient | null = null

/**
 * Lazy Prisma client for integration tests. Connects on first use, so unit
 * tests that never touch the DB don't require a running Postgres.
 *
 * Set TEST_DATABASE_URL in .env.test (or rely on the CI workflow env).
 */
export function getTestPrisma(): PrismaClient {
  if (!_prisma) {
    const url = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL
    if (!url) {
      throw new Error(
        'No TEST_DATABASE_URL or DATABASE_URL set. Start a Postgres for tests (see tests/README.md).',
      )
    }
    const adapter = new PrismaPg({ connectionString: url })
    _prisma = new PrismaClient({ adapter })
  }
  return _prisma
}

/**
 * TRUNCATE the listed tables with RESTART IDENTITY CASCADE. Use this in
 * beforeEach() of integration suites where transaction-rollback isolation
 * isn't possible (e.g. concurrency tests that need real commits).
 */
export async function truncate(tables: string[]) {
  const prisma = getTestPrisma()
  if (tables.length === 0) return
  const quoted = tables.map((t) => `"${t}"`).join(', ')
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${quoted} RESTART IDENTITY CASCADE`)
}

/**
 * Truncate every public table — heavier reset for setup/teardown.
 */
export async function truncateAll() {
  const prisma = getTestPrisma()
  const rows = await prisma.$queryRawUnsafe<Array<{ tablename: string }>>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE '_prisma%'`,
  )
  if (rows.length === 0) return
  const quoted = rows.map((r) => `"${r.tablename}"`).join(', ')
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${quoted} RESTART IDENTITY CASCADE`)
}

export async function disconnectTestPrisma() {
  if (_prisma) {
    await _prisma.$disconnect()
    _prisma = null
  }
}
