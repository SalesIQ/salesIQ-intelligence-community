/**
 * Local dev convenience: put the demo user on a (fake) active Pro subscription
 * with virtually unlimited credits, so you can test every feature without
 * tripping the trial gate or the credit balance.
 *
 * Idempotent: safe to re-run any time.
 *
 * Usage:
 *   npx tsx scripts/dev-grant-pro.ts            # demo@salesiq.local
 *   SEED_OWNER_EMAIL=foo@bar.dev npx tsx scripts/dev-grant-pro.ts
 *
 * Refuses to run against the production Supabase to prevent accidents.
 */
import { config as loadEnv } from 'dotenv'
loadEnv({ path: '.env.local' })
loadEnv({ path: '.env' })

import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import { grantMonthlyCredits } from '../src/lib/credits/service'

// Safety net: never let this script touch the prod database.
const PROD_PROJECT_REF = 'pocuovsjvyakerkjmbpb'
const dbUrl = process.env.DATABASE_URL || ''
if (dbUrl.includes(PROD_PROJECT_REF)) {
  console.error(`✗ DATABASE_URL points at the PROD Supabase (${PROD_PROJECT_REF}). Refusing.`)
  console.error('  This script is for local dev only. Check your .env.local.')
  process.exit(1)
}

const adapter = new PrismaPg({ connectionString: dbUrl })
const prisma = new PrismaClient({ adapter })

/** Fixed far-future period so grantMonthlyCredits is idempotent across re-runs. */
const FAKE_PERIOD_END = new Date('2099-12-31T00:00:00Z')
const TOPUP_TARGET = 100_000

async function main() {
  const ownerEmail = process.env.SEED_OWNER_EMAIL || 'demo@salesiq.local'
  const user = await prisma.user.findUnique({ where: { email: ownerEmail } })
  if (!user) {
    throw new Error(`User ${ownerEmail} not found. Run scripts/seed-dev.ts first.`)
  }

  console.log(`Upgrading ${ownerEmail} (workspace ${user.workspace_id}) to dev Pro mode…`)

  const seats = await prisma.user.count({
    where: { workspace_id: user.workspace_id, is_active: true },
  })

  // 1. Fake active subscription so getWorkspaceAccess returns 'subscribed'.
  await prisma.workspaceSubscription.upsert({
    where: { workspace_id: user.workspace_id },
    create: {
      workspace_id: user.workspace_id,
      stripe_customer_id: 'cus_dev_local',
      stripe_subscription_id: 'sub_dev_local',
      status: 'active',
      seats,
      currency: 'eur',
      current_period_end: FAKE_PERIOD_END,
    },
    update: {
      stripe_subscription_id: 'sub_dev_local',
      status: 'active',
      seats,
      currency: 'eur',
      current_period_end: FAKE_PERIOD_END,
    },
  })
  console.log(`✓ Subscription: status=active, seats=${seats} (fake Stripe IDs)`)

  // 2. plan='pro', clear any trial date.
  await prisma.workspace.update({
    where: { id: user.workspace_id },
    data: { plan: 'pro', trial_ends_at: null },
  })
  console.log(`✓ Workspace plan: pro`)

  // 3. Monthly allowance (idempotent on re-runs: same period_end → skipped).
  await grantMonthlyCredits(user.workspace_id, seats, FAKE_PERIOD_END)
  console.log(`✓ Monthly allowance: ${seats * 1000} AI / ${seats * 60} enrichment`)

  // 4. Refill top-up to a generous flat level (overwrites any previous value).
  await prisma.workspaceCredits.update({
    where: { workspace_id: user.workspace_id },
    data: { ai_topup: TOPUP_TARGET, enrich_topup: TOPUP_TARGET },
  })
  console.log(
    `✓ Top-up refilled: ${TOPUP_TARGET.toLocaleString('en-US')} AI / ${TOPUP_TARGET.toLocaleString('en-US')} enrichment`,
  )

  console.log('────────────────────────────────────')
  console.log('Done. The workspace is now Pro with effectively unlimited credits.')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
