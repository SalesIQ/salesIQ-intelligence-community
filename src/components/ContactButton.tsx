'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { notifyCreditsChanged } from '@/lib/client/credits-events'

interface Props {
  leadId: string
  companyName: string
}

export default function ContactButton({ leadId, companyName }: Props) {
  const [loading, setLoading] = useState(false)
  const [modalOpen, setModalOpen] = useState(false)
  const [suggestion, setSuggestion] = useState<string>('')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needsRefresh, setNeedsRefresh] = useState(false)
  const router = useRouter()

  async function handleContact() {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/leads/${leadId}/contact`, { method: 'POST' })
      const data = await res.json()
      if (!data.success) {
        const msg = data.error ?? 'Erreur inconnue'
        setError(msg)
        toast.error(`Erreur — ${msg}`)
      } else {
        notifyCreditsChanged()
        setSuggestion(data.ai_suggestion ?? '')
        setModalOpen(true)
        setNeedsRefresh(true)
      }
    } catch {
      setError('Erreur réseau')
      toast.error('Erreur réseau — vérifier la connexion')
    } finally {
      setLoading(false)
    }
  }

  function handleClose() {
    setModalOpen(false)
    if (needsRefresh) {
      router.refresh()
      setNeedsRefresh(false)
    }
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(suggestion)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <>
      {/* Trigger button */}
      <div className="flex flex-col gap-1">
        <button
          onClick={handleContact}
          disabled={loading}
          className="rounded-lg bg-[var(--btn-secondary-bg)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition whitespace-nowrap"
        >
          {loading ? 'Création...' : 'Contacter'}
        </button>
        {error && <p className="text-xs text-[var(--red-text)]">{error}</p>}
      </div>

      {/* Modal — only controlled by handleClose, never by router.refresh() */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleClose()
          }}
        >
          <div className="w-full max-w-lg rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] shadow-2xl">
            {/* Header */}
            <div className="flex items-start justify-between p-6 pb-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--emerald-bg)] border border-[var(--emerald-border)] px-2 py-0.5 text-xs font-medium text-[var(--emerald-text)]">
                    ✓ Créé dans le CRM
                  </span>
                </div>
                <p className="text-base font-medium text-[var(--text-primary)]">{companyName}</p>
                <p className="text-xs text-[var(--indigo-text)] uppercase tracking-wider mt-0.5">
                  Suggestion d&apos;accroche
                </p>
              </div>
              <button
                onClick={handleClose}
                className="text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition text-lg leading-none ml-4"
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="px-6 pb-6 space-y-4">
              {suggestion ? (
                <p className="text-sm text-[var(--text-content)] leading-relaxed whitespace-pre-wrap bg-[var(--bg-card)] rounded-lg p-4">
                  {suggestion}
                </p>
              ) : (
                <p className="text-sm text-[var(--text-tertiary)] italic">
                  Aucune suggestion générée.
                </p>
              )}

              {/* Actions */}
              <div className="flex items-center justify-between gap-3">
                {suggestion && (
                  <button
                    onClick={handleCopy}
                    className="rounded-lg border border-[var(--border-color)] px-4 py-2 text-sm text-[var(--text-content)] hover:bg-[var(--bg-input)] hover:text-[var(--text-primary)] transition"
                  >
                    {copied ? '✓ Copié !' : 'Copier le message'}
                  </button>
                )}
                <button
                  onClick={handleClose}
                  className="ml-auto rounded-lg bg-[var(--btn-secondary-bg)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--btn-secondary-bg-hover)] transition"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
