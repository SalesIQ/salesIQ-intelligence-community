'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import BuyCreditsModal from '@/components/BuyCreditsModal'
import { formatSeatPrice } from '@/lib/billing/format'

interface CreditsResponse {
  cloud: boolean
  plan?: string
  ai?: { included: number; topup: number; total: number }
  enrichment?: { included: number; topup: number; total: number }
  seatCount?: number
  seatPrice?: { eur: number; chf: number } | null
  trial?: {
    state:
      | 'self_hosted'
      | 'trial_active'
      | 'trial_ended'
      | 'subscribed'
      | 'canceled'
      | 'needs_subscription'
    productive: boolean
    trialEndsAt: string | null
    daysRemaining: number | null
  }
  subscription?: {
    status: string
    seats: number
    currency: 'eur' | 'chf'
    periodEnd: string | null
    subscribed: boolean
  }
}

const PLAN_LABELS: Record<string, string> = {
  free: 'Gratuit',
  trial: 'Essai',
  pro: 'Pro',
}

interface SerperUsage {
  usedToday: number
  limit: number
}

export default function BillingPage() {
  const [data, setData] = useState<CreditsResponse | null>(null)
  const [serper, setSerper] = useState<SerperUsage | null>(null)
  const [country, setCountry] = useState('CH')
  const [busy, setBusy] = useState(false)
  const [showBuy, setShowBuy] = useState(false)

  const seatCurrency: 'eur' | 'chf' = country === 'CH' ? 'chf' : 'eur'
  const seatPriceLabel = data?.seatPrice
    ? formatSeatPrice(data.seatPrice[seatCurrency], seatCurrency)
    : null

  useEffect(() => {
    fetch('/api/credits')
      .then((r) => r.json())
      .then(setData)
      .catch(() => setData({ cloud: false }))
    fetch('/api/billing/serper-usage')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setSerper(d))
      .catch(() => {})
  }, [])

  async function subscribe() {
    setBusy(true)
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'subscription', country }),
      })
      const d = await res.json()
      if (d.url) window.location.href = d.url
      else {
        toast.error(d.error || 'Erreur')
        setBusy(false)
      }
    } catch {
      toast.error('Erreur réseau')
      setBusy(false)
    }
  }

  async function openPortal() {
    setBusy(true)
    try {
      const res = await fetch('/api/billing/portal', { method: 'POST' })
      const d = await res.json()
      if (d.url) window.location.href = d.url
      else {
        toast.error(d.error || 'Erreur')
        setBusy(false)
      }
    } catch {
      toast.error('Erreur réseau')
      setBusy(false)
    }
  }

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <div className="border-b border-[var(--border-color)] px-8 py-4">
        <div className="max-w-2xl mx-auto">
          <Link
            href="/settings"
            className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
          >
            ← Paramètres
          </Link>
          <h1 className="text-xl font-semibold tracking-tight font-[family-name:var(--font-outfit)] mt-1">
            Abonnement &amp; crédits
          </h1>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-8 py-8 space-y-5">
        {!data && <p className="text-sm text-[var(--text-tertiary)]">Chargement…</p>}

        {data && !data.cloud && (
          <p className="text-sm text-[var(--text-tertiary)]">
            La facturation n&apos;est disponible que sur SalesIQ Cloud. Cette instance fonctionne en
            édition auto-hébergée — usage illimité.
          </p>
        )}

        {data && data.cloud && (
          <>
            {/* Trial status */}
            {data.trial?.state === 'trial_active' && (
              <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4">
                <p className="text-sm font-medium text-amber-500">
                  Essai gratuit — {data.trial.daysRemaining} jour
                  {(data.trial.daysRemaining ?? 0) > 1 ? 's' : ''} restant
                  {(data.trial.daysRemaining ?? 0) > 1 ? 's' : ''}
                </p>
                <p className="text-xs text-[var(--text-tertiary)] mt-1">
                  Vous testez SalesIQ avec {(data.ai?.total ?? 0).toLocaleString('fr-FR')} crédit(s)
                  IA. À la fin de l&apos;essai — ou une fois les crédits épuisés — abonnez-vous pour
                  continuer.
                </p>
              </div>
            )}
            {(data.trial?.state === 'trial_ended' ||
              data.trial?.state === 'canceled' ||
              data.trial?.state === 'needs_subscription') &&
              !data.subscription?.subscribed && (
                <div className="rounded-2xl border border-red-400/30 bg-red-400/10 p-4">
                  <p className="text-sm font-medium text-red-500">Votre essai est terminé</p>
                  <p className="text-xs text-[var(--text-tertiary)] mt-1">
                    Les fonctionnalités IA, cadences, enrichissement et envoi d&apos;emails sont
                    bloquées. Abonnez-vous ci-dessous pour les réactiver.
                  </p>
                </div>
              )}

            {/* Plan */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
              <p className="text-xs text-[var(--text-secondary)]">Plan actuel</p>
              <p className="text-lg font-semibold mt-1">
                {PLAN_LABELS[data.plan ?? 'free'] ?? data.plan}
                {data.subscription && data.subscription.status !== 'none' && (
                  <span className="text-xs font-normal text-[var(--text-tertiary)] ml-2">
                    ({data.subscription.status})
                  </span>
                )}
              </p>
              {data.subscription?.periodEnd && (
                <p className="text-xs text-[var(--text-tertiary)] mt-1">
                  Prochaine échéance :{' '}
                  {new Date(data.subscription.periodEnd).toLocaleDateString('fr-FR')}
                </p>
              )}
              <p className="text-xs text-[var(--text-tertiary)] mt-1">
                {data.subscription?.seats ?? data.seatCount} siège(s)
              </p>
            </div>

            {/* Credits */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs text-[var(--text-secondary)]">Crédits restants</p>
                {/* Credit packs are a subscriber-only add-on. */}
                {data.subscription?.subscribed && (
                  <button
                    onClick={() => setShowBuy(true)}
                    className="text-xs text-[var(--violet-text)] hover:underline"
                  >
                    Acheter des crédits
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4 mt-3">
                <CreditStat label="Crédits IA" data={data.ai} />
                <CreditStat label="Enrichissement" data={data.enrichment} />
              </div>
              {serper && (
                <div className="mt-4 pt-3 border-t border-[var(--border-color)]/50 flex items-center justify-between">
                  <p className="text-[10px] text-[var(--text-tertiary)]">
                    Recherches web aujourd&apos;hui
                  </p>
                  <p
                    className={`text-[10px] tabular-nums ${
                      serper.usedToday >= serper.limit
                        ? 'text-[var(--red-text)]'
                        : serper.usedToday >= serper.limit * 0.8
                          ? 'text-[var(--orange-text)]'
                          : 'text-[var(--text-tertiary)]'
                    }`}
                  >
                    {serper.usedToday.toLocaleString('fr-FR')} /{' '}
                    {serper.limit.toLocaleString('fr-FR')}
                  </p>
                </div>
              )}
            </div>

            {/* Subscription action */}
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
              {data.subscription?.subscribed ? (
                <button
                  onClick={openPortal}
                  disabled={busy}
                  className="rounded-xl bg-[var(--btn-secondary-bg)] px-5 py-2.5 text-sm text-white font-medium hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
                >
                  Gérer l&apos;abonnement
                </button>
              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-[var(--text-secondary)]">
                    Passer au plan Pro
                    {seatPriceLabel ? ` — ${seatPriceLabel} HT / siège / mois` : ''}.
                  </p>
                  <div className="flex items-center gap-2">
                    <select
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-content)] outline-none focus:border-[var(--focus-border)]"
                    >
                      <option value="CH">Suisse (CHF)</option>
                      <option value="FR">France (EUR)</option>
                      <option value="OTHER">Autre pays (EUR)</option>
                    </select>
                    <button
                      onClick={subscribe}
                      disabled={busy}
                      className="rounded-xl bg-[var(--btn-primary-bg)] px-5 py-2.5 text-sm text-white font-medium hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-50 transition"
                    >
                      {busy ? '…' : "S'abonner"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <BuyCreditsModal
        open={showBuy}
        onClose={() => setShowBuy(false)}
        currency={data?.subscription?.currency ?? 'eur'}
      />
    </main>
  )
}

function CreditStat({
  label,
  data,
}: {
  label: string
  data?: { included: number; topup: number; total: number }
}) {
  const total = data?.total ?? 0
  return (
    <div>
      <p className="text-2xl font-semibold tabular-nums">{total.toLocaleString('fr-FR')}</p>
      <p className="text-xs text-[var(--text-secondary)]">{label}</p>
      {data && data.topup > 0 && (
        <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5">
          {data.included.toLocaleString('fr-FR')} inclus + {data.topup.toLocaleString('fr-FR')}{' '}
          achetés
        </p>
      )}
    </div>
  )
}
