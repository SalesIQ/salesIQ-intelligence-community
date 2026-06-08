/**
 * One-shot setup of the SalesIQ Cloud products in Stripe.
 *
 * Creates the 5 products + prices the billing code expects, each with EUR and
 * CHF pricing. Idempotent: products/prices are tagged with `salesiq_id`
 * metadata, so re-running reuses what already exists instead of duplicating.
 *
 * Test mode (default):
 *   STRIPE_SECRET_KEY=sk_test_... npx tsx scripts/stripe-setup.ts
 *
 * Live mode (requires explicit opt-in to prevent accidents):
 *   STRIPE_SECRET_KEY=sk_live_... STRIPE_ALLOW_LIVE=1 npx tsx scripts/stripe-setup.ts
 */
import { config } from 'dotenv'
config({ path: '.env.local' })

import Stripe from 'stripe'

const key = process.env.STRIPE_SECRET_KEY
if (!key) {
  console.error('✗ STRIPE_SECRET_KEY absent de l’environnement')
  process.exit(1)
}

const isLive = key.startsWith('sk_live_')
const isTest = key.startsWith('sk_test_')
if (!isLive && !isTest) {
  console.error('✗ STRIPE_SECRET_KEY ne ressemble pas à une clé Stripe (sk_test_ ou sk_live_).')
  process.exit(1)
}
if (isLive && process.env.STRIPE_ALLOW_LIVE !== '1') {
  console.error(
    '✗ Clé LIVE détectée. Pour confirmer, relance avec STRIPE_ALLOW_LIVE=1 — sinon ce script refuse de toucher à la prod par sécurité.',
  )
  process.exit(1)
}
console.log(isLive ? '⚠️  MODE LIVE — création des produits sur la vraie compte' : '→ mode test')

const stripe = new Stripe(key)

interface Spec {
  envVar: string
  id: string
  name: string
  /** Amounts in minor units (cents / centimes). */
  eur: number
  chf: number
  recurring: boolean
}

const SPECS: Spec[] = [
  {
    envVar: 'STRIPE_PRICE_PRO_SEAT',
    id: 'pro-seat',
    name: 'SalesIQ Pro',
    // EUR carries a ~7% premium over CHF to neutralize the CHF/EUR drift —
    // otherwise eurozone customers would routinely pay less than Swiss ones.
    eur: 9500,
    chf: 8900,
    recurring: true,
  },
  {
    envVar: 'STRIPE_PRICE_AI_500',
    id: 'ai-500',
    name: '500 crédits IA',
    eur: 1900,
    chf: 1900,
    recurring: false,
  },
  {
    envVar: 'STRIPE_PRICE_AI_2000',
    id: 'ai-2000',
    name: '2 000 crédits IA',
    eur: 5900,
    chf: 5900,
    recurring: false,
  },
  {
    envVar: 'STRIPE_PRICE_ENRICH_250',
    id: 'enrich-250',
    name: "250 crédits d'enrichissement",
    eur: 2500,
    chf: 2500,
    recurring: false,
  },
  {
    envVar: 'STRIPE_PRICE_ENRICH_1000',
    id: 'enrich-1000',
    name: "1 000 crédits d'enrichissement",
    eur: 7900,
    chf: 7900,
    recurring: false,
  },
]

async function findProduct(id: string): Promise<Stripe.Product | null> {
  const res = await stripe.products.search({ query: `metadata['salesiq_id']:'${id}'` })
  return res.data[0] ?? null
}

async function ensurePrice(spec: Spec): Promise<string> {
  let product = await findProduct(spec.id)
  if (product) {
    console.log(`  · produit existant : ${spec.name}`)
  } else {
    product = await stripe.products.create({
      name: spec.name,
      metadata: { salesiq_id: spec.id },
    })
    console.log(`  + produit créé     : ${spec.name}`)
  }

  // `currency_options` is an expandable field on Price — without expand, it's
  // omitted, which would make every re-run see CHF as undefined and pointlessly
  // archive + recreate prices that haven't actually changed.
  const prices = await stripe.prices.list({
    product: product.id,
    active: true,
    limit: 100,
    expand: ['data.currency_options'],
  })
  const existing = prices.data.find((p) => p.metadata?.salesiq_id === spec.id)
  if (existing) {
    // Stripe prices are immutable. If the desired amount changed, archive the
    // old price (existing subscriptions keep billing at it until migrated)
    // and fall through to create a fresh one at the new amount.
    const existingChf = existing.currency_options?.chf?.unit_amount
    const sameAmount = existing.unit_amount === spec.eur && existingChf === spec.chf
    if (sameAmount) {
      console.log(`  · prix existant réutilisé`)
      return existing.id
    }
    await stripe.prices.update(existing.id, { active: false })
    console.log(
      `  - prix obsolète archivé : ${(existing.unit_amount ?? 0) / 100} EUR / ${(existingChf ?? 0) / 100} CHF`,
    )
  }

  const params: Stripe.PriceCreateParams = {
    product: product.id,
    currency: 'eur',
    unit_amount: spec.eur,
    currency_options: { chf: { unit_amount: spec.chf } },
    metadata: { salesiq_id: spec.id },
  }
  if (spec.recurring) params.recurring = { interval: 'month' }

  const price = await stripe.prices.create(params)
  console.log(
    `  + prix créé        : ${spec.eur / 100} EUR / ${spec.chf / 100} CHF${spec.recurring ? ' / mois' : ''}`,
  )
  return price.id
}

async function main() {
  console.log('Configuration des produits SalesIQ Cloud sur Stripe (mode test)\n')
  const results: Array<[string, string]> = []
  for (const spec of SPECS) {
    console.log(spec.name)
    results.push([spec.envVar, await ensurePrice(spec)])
    console.log()
  }

  console.log('─────────────────────────────────────────────')
  console.log('À reporter dans .env.local (puis 1Password) :\n')
  for (const [envVar, priceId] of results) {
    console.log(`${envVar}="${priceId}"`)
  }
  console.log('─────────────────────────────────────────────')
}

main().catch((e) => {
  console.error('\n✗ Échec :', e instanceof Error ? e.message : e)
  process.exit(1)
})
