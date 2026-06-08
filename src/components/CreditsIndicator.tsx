'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { onCreditsChanged } from '@/lib/client/credits-events'

interface CreditsData {
  cloud: boolean
  ai?: { total: number }
  enrichment?: { total: number }
  trial?: {
    state:
      | 'self_hosted'
      | 'trial_active'
      | 'trial_ended'
      | 'subscribed'
      | 'canceled'
      | 'needs_subscription'
    daysRemaining: number | null
  }
}

/**
 * Persistent sidebar indicator of remaining credits (Cloud edition only).
 * Renders nothing when `SALESIQ_CLOUD` is off. Refreshes on mount, on window
 * focus, and every 60s — same lightweight pattern as the pipeline counter.
 */
export default function CreditsIndicator() {
  const [data, setData] = useState<CreditsData | null>(null)

  useEffect(() => {
    let active = true
    const load = () => {
      fetch('/api/credits')
        .then((r) => r.json())
        .then((d: CreditsData) => {
          if (active) setData(d)
        })
        .catch(() => {})
    }
    load()
    window.addEventListener('focus', load)
    // Refetch the instant a credit-consuming action reports success.
    const unsubscribe = onCreditsChanged(load)
    const id = setInterval(load, 60000)
    return () => {
      active = false
      window.removeEventListener('focus', load)
      unsubscribe()
      clearInterval(id)
    }
  }, [])

  if (!data || !data.cloud) return null

  const ai = data.ai?.total ?? 0
  const enrich = data.enrichment?.total ?? 0
  const aiLow = ai <= 0
  const enrichLow = enrich <= 0

  const trialState = data.trial?.state
  const trialDays = data.trial?.daysRemaining ?? 0
  const trialEnded =
    trialState === 'trial_ended' || trialState === 'canceled' || trialState === 'needs_subscription'

  return (
    <Link
      href="/settings/billing"
      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[12px] text-[var(--sidebar-text)] hover:text-white hover:bg-white/[0.04] transition-all duration-200"
    >
      <span className="flex items-center gap-1.5 font-medium">
        Crédits
        {trialState === 'trial_active' && (
          <span className="rounded-full bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">
            Essai · {trialDays}j
          </span>
        )}
        {trialEnded && (
          <span className="rounded-full bg-red-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-red-400">
            Essai terminé
          </span>
        )}
      </span>
      <span className="flex items-center gap-2 font-semibold tabular-nums">
        <span className={aiLow ? 'text-red-400' : 'text-[var(--sidebar-text-active)]'}>
          IA {ai.toLocaleString('fr-FR')}
        </span>
        <span className="text-[var(--sidebar-icon)]">·</span>
        <span className={enrichLow ? 'text-red-400' : 'text-[var(--sidebar-text-active)]'}>
          Enr {enrich.toLocaleString('fr-FR')}
        </span>
      </span>
    </Link>
  )
}
