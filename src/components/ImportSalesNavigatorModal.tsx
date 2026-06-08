'use client'

import { useState, useEffect } from 'react'
import { notifyLinkedInChanged } from '@/lib/client/linkedin-events'

interface Props {
  isOpen: boolean
  onClose: () => void
  onImportComplete: (count: number) => void
}

interface SavedSearch {
  id: string
  title: string
}

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

interface LinkedInUsage {
  usedToday: number
  recommended: number
  salesNav: boolean
}

export default function ImportSalesNavigatorModal({ isOpen, onClose, onImportComplete }: Props) {
  const [step, setStep] = useState<'select' | 'confirm' | 'importing' | 'done'>('select')
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>([])
  const [loadingSearches, setLoadingSearches] = useState(false)
  const [selectedId, setSelectedId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [usage, setUsage] = useState<LinkedInUsage | null>(null)
  const [result, setResult] = useState<{
    imported: number
    duplicates: number
    errors: string[]
    quota_remaining: number
  } | null>(null)

  // Load saved searches when modal opens
  useEffect(() => {
    if (!isOpen) return
    setLoadingSearches(true)
    fetch('/api/linkedin/saved-searches')
      .then((r) => r.json())
      .then((data) => {
        setSavedSearches(data.items || [])
        if (data.error) setError(data.error)
      })
      .catch(() => setError('Impossible de charger les saved searches'))
      .finally(() => setLoadingSearches(false))
  }, [isOpen])

  function reset() {
    setStep('select')
    setSelectedId('')
    setError(null)
    setResult(null)
    setUsage(null)
  }

  async function goToConfirm() {
    if (!selectedId) {
      setError('Selectionnez une saved search')
      return
    }
    setError(null)
    // Fetch current usage so the confirmation step can show actionable numbers.
    try {
      const r = await fetch('/api/linkedin/usage')
      if (r.ok) {
        const u = (await r.json()) as LinkedInUsage
        setUsage(u)
      }
    } catch {
      // Usage fetch is informational only — proceed even if it fails.
    }
    setStep('confirm')
  }

  function handleClose() {
    reset()
    onClose()
  }

  async function handleImport() {
    if (!selectedId) {
      setError('Selectionnez une saved search')
      return
    }

    setError(null)
    setStep('importing')

    try {
      const res = await fetch('/api/import/sales-navigator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ savedSearchId: selectedId }),
      })
      const data = await res.json()

      if (!res.ok) {
        setError(data.error || 'Erreur serveur')
        setStep('select')
        return
      }

      setResult(data)
      setStep('done')
      notifyLinkedInChanged()
      if (data.imported > 0) onImportComplete(data.imported)
    } catch {
      setError('Erreur reseau')
      setStep('select')
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center">
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl shadow-2xl shadow-black/30 animate-scale-in w-full max-w-xl mx-4 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-[var(--border-color)]">
          <h2 className="text-base font-semibold tracking-tight font-[family-name:var(--font-outfit)] text-[var(--text-primary)]">
            Importer une Saved Search
          </h2>
          <button
            onClick={handleClose}
            className="text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
          >
            ✕
          </button>
        </div>

        <div className="p-6">
          {/* Step 1 — Select saved search */}
          {step === 'select' && (
            <div className="space-y-4">
              {loadingSearches ? (
                <div className="flex items-center gap-2 text-sm text-[var(--text-tertiary)]">
                  <Spinner /> Chargement des saved searches...
                </div>
              ) : savedSearches.length > 0 ? (
                <div>
                  <label className="text-xs font-medium text-[var(--text-secondary)] mb-1.5 block">
                    Selectionnez une Saved Search
                  </label>
                  <select
                    value={selectedId}
                    onChange={(e) => {
                      setSelectedId(e.target.value)
                      setError(null)
                    }}
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] transition-all"
                  >
                    <option value="">— Choisir une saved search —</option>
                    {savedSearches.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)]/50 px-4 py-3">
                  <p className="text-xs text-[var(--text-tertiary)]">
                    {error ||
                      'Aucune saved search trouvee. Creez une recherche sauvegardee dans Sales Navigator puis revenez ici.'}
                  </p>
                </div>
              )}

              <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)]/50 px-3 py-2">
                <p className="text-[10px] text-[var(--text-tertiary)]">
                  Les contacts et leurs entreprises seront crees automatiquement dans le CRM.
                </p>
              </div>

              {error && savedSearches.length > 0 && (
                <p className="text-xs text-[var(--red-text)]">{error}</p>
              )}

              <button
                onClick={goToConfirm}
                disabled={!selectedId}
                className="w-full rounded-xl bg-[var(--btn-secondary-bg)] py-2.5 text-sm font-medium text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
              >
                Lancer l&apos;import
              </button>
            </div>
          )}

          {/* Step 1.5 — Confirm (LinkedIn budget pre-flight) */}
          {step === 'confirm' && (
            <div className="space-y-4">
              <div className="rounded-lg border border-amber-400/40 bg-amber-400/5 px-4 py-3">
                <p className="text-sm text-amber-300 font-medium mb-2">
                  Cet import va générer plusieurs actions LinkedIn
                </p>
                <p className="text-xs text-[var(--text-secondary)] mb-3">
                  Sales Navigator récupère ~20 personnes par page, et peut en parcourir des
                  dizaines. Selon la taille de votre Saved Search, l&apos;opération peut générer
                  plusieurs centaines d&apos;actions sur votre compte LinkedIn.
                </p>
                {usage && (
                  <p className="text-xs text-[var(--text-secondary)]">
                    Vous êtes à{' '}
                    <strong className="tabular-nums">
                      {usage.usedToday.toLocaleString('fr-FR')}/
                      {usage.recommended.toLocaleString('fr-FR')}
                    </strong>{' '}
                    actions aujourd&apos;hui (recommandation{' '}
                    {usage.salesNav ? 'Sales Navigator' : 'LinkedIn Classic'}).
                  </p>
                )}
                <p className="text-[10px] text-[var(--text-tertiary)] mt-2">
                  LinkedIn applique ses propres limites quotidiennes. Pour éviter un blocage,
                  espacez les imports.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setStep('select')}
                  className="flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] py-2.5 text-sm text-[var(--text-content)] hover:bg-[var(--bg-input-hover)] transition"
                >
                  Annuler
                </button>
                <button
                  onClick={handleImport}
                  className="flex-1 rounded-xl bg-[var(--btn-secondary-bg)] py-2.5 text-sm font-medium text-white hover:bg-[var(--btn-secondary-bg-hover)] transition"
                >
                  Confirmer et lancer
                </button>
              </div>
            </div>
          )}

          {/* Step 2 — Importing */}
          {step === 'importing' && (
            <div className="text-center py-10">
              <div className="flex justify-center mb-4">
                <Spinner />
              </div>
              <p className="text-sm text-[var(--text-content)] font-medium mb-2">
                Import en cours...
              </p>
              <p className="text-xs text-[var(--text-tertiary)]">
                Recuperation des contacts depuis Sales Navigator
              </p>
              <p className="text-[10px] text-[var(--text-tertiary)] mt-1">
                Cela peut prendre 10 a 30 secondes
              </p>
            </div>
          )}

          {/* Step 3 — Done */}
          {step === 'done' && result && (
            <div className="text-center py-10">
              <p className="text-xl font-semibold tracking-tight font-[family-name:var(--font-outfit)] text-[var(--text-primary)] mb-1">
                Import termine
              </p>
              <p className="text-sm text-[var(--text-secondary)] mb-1">
                {result.imported} contact{result.imported > 1 ? 's' : ''} importe
                {result.imported > 1 ? 's' : ''}
              </p>
              {result.duplicates > 0 && (
                <p className="text-xs text-[var(--text-tertiary)] mb-1">
                  {result.duplicates} doublon{result.duplicates > 1 ? 's' : ''} ignore
                  {result.duplicates > 1 ? 's' : ''}
                </p>
              )}

              {result.errors.length > 0 && (
                <div className="text-left rounded-lg border border-red-900/40 bg-[var(--red-bg)] px-3 py-2 mb-4">
                  <p className="text-xs text-[var(--red-text)] font-medium mb-1">
                    {result.errors.length} erreur{result.errors.length > 1 ? 's' : ''} :
                  </p>
                  {result.errors.slice(0, 5).map((e, i) => (
                    <p key={i} className="text-[10px] text-[var(--red-text)]/80">
                      {e}
                    </p>
                  ))}
                </div>
              )}

              <button
                onClick={handleClose}
                className="rounded-xl bg-[var(--btn-secondary-bg)] px-5 py-2 text-sm text-white hover:bg-[var(--btn-secondary-bg-hover)] transition"
              >
                Voir les contacts
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
