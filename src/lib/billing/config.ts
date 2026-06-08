/**
 * Billing configuration for SalesIQ Cloud — Stripe price IDs, top-up packs
 * and the currency rule. Price IDs come from env so the same code runs
 * against Stripe test and live modes. (The card-less trial lives in
 * src/lib/billing/trial.ts.)
 */
import type { CreditType } from '@/lib/credits/service'

export type Currency = 'eur' | 'chf'

/** Stripe price IDs (test or live, from env). */
export const STRIPE_PRICES = {
  proSeat: process.env.STRIPE_PRICE_PRO_SEAT ?? '',
  ai500: process.env.STRIPE_PRICE_AI_500 ?? '',
  ai2000: process.env.STRIPE_PRICE_AI_2000 ?? '',
  enrich250: process.env.STRIPE_PRICE_ENRICH_250 ?? '',
  enrich1000: process.env.STRIPE_PRICE_ENRICH_1000 ?? '',
}

/** A one-time credit top-up purchasable from the billing page. */
export interface CreditPack {
  id: string
  priceId: string
  creditType: CreditType
  amount: number
  label: string
}

export const CREDIT_PACKS: CreditPack[] = [
  {
    id: 'ai-500',
    priceId: STRIPE_PRICES.ai500,
    creditType: 'ai',
    amount: 500,
    label: '500 crédits IA',
  },
  {
    id: 'ai-2000',
    priceId: STRIPE_PRICES.ai2000,
    creditType: 'ai',
    amount: 2000,
    label: '2 000 crédits IA',
  },
  {
    id: 'enrich-250',
    priceId: STRIPE_PRICES.enrich250,
    creditType: 'enrichment',
    amount: 250,
    label: "250 crédits d'enrichissement",
  },
  {
    id: 'enrich-1000',
    priceId: STRIPE_PRICES.enrich1000,
    creditType: 'enrichment',
    amount: 1000,
    label: "1 000 crédits d'enrichissement",
  },
]

export function getCreditPack(id: string): CreditPack | undefined {
  return CREDIT_PACKS.find((p) => p.id === id)
}

/** Billing currency from an ISO country code: Switzerland → CHF, else EUR. */
export function currencyForCountry(country: string | null | undefined): Currency {
  return (country ?? '').toUpperCase() === 'CH' ? 'chf' : 'eur'
}
