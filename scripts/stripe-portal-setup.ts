/**
 * One-shot setup of the Stripe Customer Portal configuration (test mode).
 *
 * The portal lets customers update their card, see invoices, and cancel —
 * cancellation set to `at_period_end` so a customer keeps access and credits
 * until the period they already paid for ends.
 *
 * Idempotent: the config is tagged with `salesiq: 'portal'` metadata, so
 * re-running updates the existing one instead of creating a duplicate.
 *
 * Run: STRIPE key must be in .env.local, then `npx tsx scripts/stripe-portal-setup.ts`
 */
import { config } from 'dotenv'
config({ path: '.env.local' })

import Stripe from 'stripe'

const key = process.env.STRIPE_SECRET_KEY
if (!key) {
  console.error('✗ STRIPE_SECRET_KEY absent de .env.local')
  process.exit(1)
}
if (!key.startsWith('sk_test_')) {
  console.error('✗ La clé n’est pas une clé de test (sk_test_). Abandon par sécurité.')
  process.exit(1)
}

const stripe = new Stripe(key, { apiVersion: '2026-04-22.dahlia' })

const params: Stripe.BillingPortal.ConfigurationCreateParams = {
  business_profile: {
    headline: 'SalesIQ — gérez votre abonnement et vos paiements',
  },
  features: {
    customer_update: { enabled: true, allowed_updates: ['email', 'address', 'name', 'phone'] },
    invoice_history: { enabled: true },
    payment_method_update: { enabled: true },
    // Cancellation takes effect at the end of the paid period — the customer
    // keeps access and credits until then.
    subscription_cancel: { enabled: true, mode: 'at_period_end' },
  },
  metadata: { salesiq: 'portal' },
}

async function main() {
  const existing = await stripe.billingPortal.configurations.list({ limit: 100 })
  const mine = existing.data.find((c) => c.metadata?.salesiq === 'portal')

  let configId: string
  if (mine) {
    const updated = await stripe.billingPortal.configurations.update(mine.id, params)
    configId = updated.id
    console.log(`· configuration de portail mise à jour : ${configId}`)
    console.log(`  is_default: ${updated.is_default}`)
  } else {
    const created = await stripe.billingPortal.configurations.create(params)
    configId = created.id
    console.log(`+ configuration de portail créée : ${configId}`)
    console.log(`  is_default: ${created.is_default}`)
  }

  console.log('\n─────────────────────────────────────────────')
  console.log('Annulation : at_period_end ✓  ·  Cartes : modifiables ✓')
  console.log('À reporter dans .env.local :\n')
  console.log(`STRIPE_PORTAL_CONFIG_ID="${configId}"`)
  console.log('─────────────────────────────────────────────')
}

main().catch((e) => {
  console.error('\n✗ Échec :', e instanceof Error ? e.message : e)
  process.exit(1)
})
