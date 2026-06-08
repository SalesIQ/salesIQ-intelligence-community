/**
 * Client-safe billing formatters (no Stripe / server imports — usable from
 * client components).
 */

/** Format a per-seat amount for display, e.g. `CHF 89` or `89 €`. */
export function formatSeatPrice(amount: number, currency: 'eur' | 'chf'): string {
  const n = amount.toLocaleString('fr-FR')
  return currency === 'chf' ? `CHF ${n}` : `${n} €`
}
