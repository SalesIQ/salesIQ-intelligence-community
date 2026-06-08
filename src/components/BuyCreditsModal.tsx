'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import Modal from './ui/Modal'

interface Props {
  open: boolean
  onClose: () => void
  currency: 'eur' | 'chf'
}

const PACKS = [
  { id: 'ai-500', label: '500 crédits IA', price: 19 },
  { id: 'ai-2000', label: '2 000 crédits IA', price: 59 },
  { id: 'enrich-250', label: "250 crédits d'enrichissement", price: 25 },
  { id: 'enrich-1000', label: "1 000 crédits d'enrichissement", price: 79 },
]

/** Lists the top-up packs; each opens a Stripe Checkout for a one-time payment. */
export default function BuyCreditsModal({ open, onClose, currency }: Props) {
  const [loading, setLoading] = useState<string | null>(null)
  const symbol = currency === 'chf' ? 'CHF' : '€'

  async function buy(packId: string) {
    setLoading(packId)
    try {
      const res = await fetch('/api/billing/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'topup', packId }),
      })
      const data = await res.json()
      if (data.url) {
        window.location.href = data.url
      } else {
        toast.error(data.error || 'Erreur')
        setLoading(null)
      }
    } catch {
      toast.error('Erreur réseau')
      setLoading(null)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Acheter des crédits">
      <div className="space-y-2">
        {PACKS.map((p) => (
          <button
            key={p.id}
            onClick={() => buy(p.id)}
            disabled={loading !== null}
            className="w-full flex items-center justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 text-left hover:border-[var(--violet-border)] hover:bg-[var(--violet-bg)] transition disabled:opacity-50"
          >
            <span className="text-sm text-[var(--text-primary)]">{p.label}</span>
            <span className="text-sm font-semibold text-[var(--text-primary)] tabular-nums">
              {loading === p.id ? '…' : `${symbol} ${p.price}`}
            </span>
          </button>
        ))}
      </div>
      <p className="text-[10px] text-[var(--text-tertiary)] mt-3">
        Paiement sécurisé via Stripe. Les crédits achetés n&apos;expirent pas.
      </p>
    </Modal>
  )
}
