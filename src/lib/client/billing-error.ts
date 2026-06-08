import toast from 'react-hot-toast'

/**
 * Friendly client-side handling for billing-related error responses.
 *
 * Productive API routes return:
 *   - HTTP 402 with `{ error: 'trial_ended' }`         — card-less trial is over
 *   - HTTP 402 with `{ error: 'insufficient_credits' }` — out of credits
 *   - HTTP 429 with `{ error: 'serper_daily_cap' }`     — daily web-search quota hit
 *
 * Call this from a fetch error branch: it shows a clear message and, for an
 * ended trial, routes the user to the billing page. Returns true when it
 * handled the error — the caller should then stop (skip its generic toast).
 */
export function handleBillingError(
  status: number,
  body: { error?: string } | null | undefined,
): boolean {
  if (!body) return false
  if (status === 402) {
    if (body.error === 'trial_ended') {
      toast.error('Votre essai est terminé — abonnez-vous pour continuer')
      setTimeout(() => {
        window.location.href = '/settings/billing'
      }, 1800)
      return true
    }
    if (body.error === 'insufficient_credits') {
      toast.error('Crédits épuisés — rechargez depuis la page Abonnement')
      return true
    }
  }
  if (status === 429 && body.error === 'serper_daily_cap') {
    toast.error(
      "Limite quotidienne d'analyses web atteinte. Réessayez demain (réinitialisation à minuit UTC).",
      { duration: 6000 },
    )
    return true
  }
  return false
}
