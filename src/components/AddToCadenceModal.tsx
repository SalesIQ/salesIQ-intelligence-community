'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'

interface Cadence {
  id: string
  name: string
  status: string
}

interface Props {
  isOpen: boolean
  onClose: () => void
  contactIds: string[]
  onSuccess?: () => void
}

export default function AddToCadenceModal({ isOpen, onClose, contactIds, onSuccess }: Props) {
  const [mode, setMode] = useState<'existing' | 'new' | null>(null)
  const [cadences, setCadences] = useState<Cadence[]>([])
  const [selectedCadenceId, setSelectedCadenceId] = useState('')
  const [loading, setLoading] = useState(false)
  const [adding, setAdding] = useState(false)
  const router = useRouter()

  useEffect(() => {
    if (!isOpen) {
      setMode(null)
      setSelectedCadenceId('')
      return
    }
    setLoading(true)
    fetch('/api/cadences')
      .then((r) => r.json())
      .then((d) => setCadences((d.cadences || []).filter((c: Cadence) => c.status !== 'completed')))
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [isOpen])

  async function handleAddToExisting() {
    if (!selectedCadenceId) return
    setAdding(true)
    try {
      const res = await fetch(`/api/cadences/${selectedCadenceId}/add-contacts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contactIds }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success(
          `${data.added} contact${data.added > 1 ? 's' : ''} ajouté${data.added > 1 ? 's' : ''}${data.skipped > 0 ? ` (${data.skipped} déjà présent${data.skipped > 1 ? 's' : ''})` : ''}`,
        )
        onSuccess?.()
        onClose()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setAdding(false)
    }
  }

  function handleCreateNew() {
    router.push(`/cadences?preselect=${contactIds.join(',')}`)
    onClose()
  }

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-md rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] shadow-2xl">
        <div className="flex items-center justify-between p-5 border-b border-[var(--border-color)]">
          <p className="text-sm font-semibold text-[var(--text-primary)]">Ajouter à une cadence</p>
          <button
            onClick={onClose}
            className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition text-lg"
          >
            ✕
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-xs text-[var(--text-tertiary)]">
            {contactIds.length} contact{contactIds.length > 1 ? 's' : ''} sélectionné
            {contactIds.length > 1 ? 's' : ''}
          </p>

          {!mode && (
            <div className="space-y-2">
              <button
                onClick={() => setMode('existing')}
                disabled={loading || cadences.length === 0}
                className="w-full rounded-lg border border-[var(--border-color)] p-4 text-left hover:bg-[var(--bg-card-hover)] transition disabled:opacity-50"
              >
                <p className="text-sm font-medium text-[var(--text-primary)]">Cadence existante</p>
                <p className="text-xs text-[var(--text-tertiary)] mt-1">
                  {loading
                    ? 'Chargement...'
                    : cadences.length === 0
                      ? 'Aucune cadence active'
                      : `Ajouter à une des ${cadences.length} cadence${cadences.length > 1 ? 's' : ''}`}
                </p>
              </button>
              <button
                onClick={handleCreateNew}
                className="w-full rounded-lg border border-[var(--border-color)] p-4 text-left hover:bg-[var(--bg-card-hover)] transition"
              >
                <p className="text-sm font-medium text-[var(--text-primary)]">Nouvelle cadence</p>
                <p className="text-xs text-[var(--text-tertiary)] mt-1">
                  Créer une nouvelle cadence avec cette sélection
                </p>
              </button>
            </div>
          )}

          {mode === 'existing' && (
            <div className="space-y-3">
              <select
                value={selectedCadenceId}
                onChange={(e) => setSelectedCadenceId(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-content)] outline-none focus:border-[var(--focus-border)]"
              >
                <option value="">— Sélectionner une cadence —</option>
                {cadences.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.status})
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <button
                  onClick={() => setMode(null)}
                  className="rounded-lg border border-[var(--border-color)] px-4 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                >
                  Retour
                </button>
                <button
                  onClick={handleAddToExisting}
                  disabled={!selectedCadenceId || adding}
                  className="flex-1 rounded-xl bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-50 transition"
                >
                  {adding ? 'Ajout...' : 'Ajouter'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
