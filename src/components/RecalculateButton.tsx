'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'

export default function RecalculateButton() {
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function handleRecalculate() {
    setLoading(true)
    const tid = toast.loading('Calcul des scores de similarité...')
    try {
      const res = await fetch('/api/scoring/recalculate', { method: 'POST' })
      const data = await res.json()
      if (data.success) {
        toast.success(`${data.updated} scores mis à jour`, { id: tid, duration: 3000 })
        router.refresh()
      } else {
        toast.error('Erreur lors du recalcul', { id: tid })
      }
    } catch {
      toast.error('Erreur réseau', { id: tid })
    } finally {
      setLoading(false)
    }
  }

  return (
    <button
      onClick={handleRecalculate}
      disabled={loading}
      className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs text-[var(--text-content)] hover:bg-[var(--bg-input)] hover:border-[var(--text-tertiary)] disabled:opacity-50 disabled:cursor-not-allowed transition"
    >
      {loading ? (
        <span className="flex items-center gap-1.5">
          <svg className="h-3 w-3 animate-spin" viewBox="0 0 24 24" fill="none">
            <circle
              className="opacity-25"
              cx="12"
              cy="12"
              r="10"
              stroke="currentColor"
              strokeWidth="4"
            />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
          </svg>
          Recalcul...
        </span>
      ) : (
        '⟳ Recalculer les scores'
      )}
    </button>
  )
}
