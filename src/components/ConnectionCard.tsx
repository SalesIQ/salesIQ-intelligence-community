'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'

interface Props {
  provider: string
  title: string
  icon: string
  description: string
  isConnected: boolean
  connectedEmail?: string | null
  blockedBy?: string | null
}

export default function ConnectionCard({
  provider,
  title,
  icon,
  description,
  isConnected,
  connectedEmail,
  blockedBy,
}: Props) {
  const [showChangeConfirm, setShowChangeConfirm] = useState(false)
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false)
  const [loading, setLoading] = useState(false)

  // Open a popup for Unipile-based auth (LinkedIn + Microsoft)
  async function openUnipilePopup(apiPath: string) {
    setLoading(true)
    try {
      const res = await fetch(`/api/auth/${apiPath}`, { method: 'POST' })
      const data = await res.json()
      if (!data.url) {
        setLoading(false)
        if (data.message) {
          toast.error(data.message)
        } else if (data.error) {
          toast.error(data.error)
        }
        return
      }

      const w = 500
      const h = 700
      const left = window.screenX + (window.innerWidth - w) / 2
      const top = window.screenY + (window.innerHeight - h) / 2
      const popup = window.open(
        data.url,
        `${apiPath}_auth`,
        `width=${w},height=${h},left=${left},top=${top},toolbar=no,menubar=no`,
      )

      const timer = setInterval(() => {
        if (!popup || popup.closed) {
          clearInterval(timer)
          setLoading(false)

          // For Microsoft: after Unipile popup closes, redirect to Graph OAuth for calendar
          if (provider === 'microsoft') {
            window.location.href = '/api/auth/microsoft'
          } else {
            window.location.reload()
          }
        }
      }, 1000)
    } catch {
      setLoading(false)
    }
  }

  // Map providers to their API paths and connection methods
  const popupProviders: Record<string, string> = {
    linkedin_unipile: 'linkedin',
    outlook_unipile: 'outlook-unipile',
    gmail_unipile: 'gmail-unipile',
  }

  const redirectProviders: Record<string, string> = {
    microsoft: '/api/auth/microsoft',
    google: '/api/auth/google',
  }

  function getDisconnectPath(): string {
    if (provider === 'linkedin_unipile') return 'linkedin'
    if (provider === 'outlook_unipile') return 'outlook-unipile'
    if (provider === 'gmail_unipile') return 'gmail-unipile'
    return provider
  }

  function handleConnect() {
    if (popupProviders[provider]) {
      openUnipilePopup(popupProviders[provider])
    } else if (redirectProviders[provider]) {
      window.location.href = redirectProviders[provider]
    }
  }

  function handleChange() {
    setShowChangeConfirm(true)
  }

  function handleConfirmChange() {
    handleConnect()
    setShowChangeConfirm(false)
  }

  async function handleDisconnect() {
    if (!confirmingDisconnect) {
      setConfirmingDisconnect(true)
      setTimeout(() => setConfirmingDisconnect(false), 3000)
      return
    }
    setLoading(true)
    await fetch(`/api/auth/${getDisconnectPath()}`, { method: 'DELETE' })
    window.location.reload()
  }

  return (
    <section className="rounded-xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] p-5 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <span className="text-2xl">{icon}</span>
          <div>
            <div className="flex items-center gap-2">
              <p className="text-sm font-semibold text-[var(--text-primary)]">{title}</p>
              {isConnected && (
                <span className="rounded-full border border-[var(--emerald-border)] bg-[var(--emerald-bg)] px-2 py-0.5 text-[10px] text-[var(--emerald-text)]">
                  Connecté
                </span>
              )}
            </div>
            <p className="text-xs text-[var(--text-tertiary)]">{description}</p>
            {isConnected && connectedEmail && (
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">{connectedEmail}</p>
            )}
          </div>
        </div>

        {isConnected ? (
          <div className="flex gap-2">
            <button
              onClick={handleChange}
              className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-tertiary)] transition"
            >
              Changer de compte
            </button>
            <button
              onClick={handleDisconnect}
              disabled={loading}
              className={`rounded-lg border px-3 py-1.5 text-xs transition ${confirmingDisconnect ? 'border-red-600 bg-red-600 text-white' : 'border-[var(--red-border)]/60 text-[var(--red-text)] hover:border-red-600 hover:text-[var(--red-text)]'} disabled:opacity-50`}
            >
              {loading ? '...' : confirmingDisconnect ? 'Confirmer ?' : 'Déconnecter'}
            </button>
          </div>
        ) : blockedBy ? (
          <button
            disabled
            className="rounded-lg border border-[var(--border-color)] px-4 py-1.5 text-xs text-[var(--text-tertiary)] cursor-not-allowed"
          >
            Non disponible
          </button>
        ) : (
          <button
            onClick={handleConnect}
            disabled={loading}
            className="rounded-lg bg-[var(--btn-secondary-bg)] px-4 py-1.5 text-sm text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
          >
            {loading ? '...' : 'Connecter'}
          </button>
        )}
      </div>

      {showChangeConfirm && (
        <div className="rounded-lg border border-orange-900/40 bg-[var(--orange-bg)] px-4 py-3 flex items-center justify-between">
          <p className="text-xs text-[var(--orange-text)]">Remplacer le compte connecté ?</p>
          <div className="flex gap-2">
            <button
              onClick={() => setShowChangeConfirm(false)}
              className="rounded border border-[var(--border-color)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
            >
              Annuler
            </button>
            <button
              onClick={handleConfirmChange}
              className="rounded bg-[var(--btn-primary-bg)] px-3 py-1 text-xs text-white hover:bg-[var(--btn-primary-bg-hover)] transition"
            >
              Confirmer
            </button>
          </div>
        </div>
      )}

      {isConnected && (
        <p className="text-[10px] text-[var(--text-tertiary)]">
          Un seul compte autorisé par service
        </p>
      )}
      {blockedBy && !isConnected && (
        <p className="text-[10px] text-[var(--text-tertiary)]">
          Un compte email est déjà connecté ({blockedBy})
        </p>
      )}
    </section>
  )
}
