import type Stripe from 'stripe'
import { getStripe } from '@/lib/stripe'
import { STRIPE_PRICES } from '@/lib/billing/config'
import { logError } from '@/lib/logger'

/**
 * Per-seat monthly price, in major units (e.g. 89), for both billing
 * currencies. Read straight from the Stripe Price so the figure shown in the
 * UI is always exactly what Stripe will charge — no hardcoded amount that can
 * drift. Used by the billing page and the pre-invite confirmation.
 */
export interface SeatPrices {
  eur: number
  chf: number
}

const TTL_MS = 60 * 60 * 1000 // 1h — the seat price changes very rarely.
let cache: { at: number; value: SeatPrices | null } | null = null

/** Read `unit_amount` (in cents) for a currency from a Stripe Price. */
function centsFor(price: Stripe.Price, currency: 'eur' | 'chf'): number | null {
  if (price.currency === currency && price.unit_amount != null) return price.unit_amount
  return price.currency_options?.[currency]?.unit_amount ?? null
}

/** Per-seat monthly price for both currencies, cached. `null` if unavailable. */
export async function getSeatPrices(): Promise<SeatPrices | null> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value
  if (!STRIPE_PRICES.proSeat) return null

  let value: SeatPrices | null = null
  try {
    const price = await getStripe().prices.retrieve(STRIPE_PRICES.proSeat, {
      expand: ['currency_options'],
    })
    const eurCents = centsFor(price, 'eur')
    const chfCents = centsFor(price, 'chf')
    if (eurCents != null || chfCents != null) {
      // Fall back to the other currency if one isn't configured in Stripe.
      const eur = (eurCents ?? chfCents) as number
      const chf = (chfCents ?? eurCents) as number
      value = { eur: eur / 100, chf: chf / 100 }
    }
  } catch (e) {
    logError('billing-pricing', e)
    return null // don't cache transient failures
  }

  cache = { at: Date.now(), value }
  return value
}
