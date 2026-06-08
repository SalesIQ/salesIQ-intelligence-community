import Stripe from 'stripe'

/**
 * Lazily-created Stripe client. Created on first use so importing this module
 * never crashes a self-hosted deployment that has no Stripe key configured.
 */
let client: Stripe | null = null

export function getStripe(): Stripe {
  if (client) return client
  const key = process.env.STRIPE_SECRET_KEY
  if (!key) throw new Error('STRIPE_SECRET_KEY is not configured')
  // Pin the API version so the request/response shapes are deterministic
  // across SDK upgrades and environments.
  client = new Stripe(key, { apiVersion: '2026-04-22.dahlia' })
  return client
}
