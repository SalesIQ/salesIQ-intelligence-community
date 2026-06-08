'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import { notifyCreditsChanged } from '@/lib/client/credits-events'

interface Props {
  previousSearches: string[]
}

export default function SearchBar({ previousSearches }: Props) {
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function handleSearch(searchQuery: string) {
    const q = searchQuery.trim()
    if (!q || loading) return

    setQuery(q)
    setLoading(true)

    const tid = toast.loading('Claude recherche sur le web...')
    try {
      const res = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      })
      const data = (await res.json()) as { success: boolean; count?: number; error?: string }

      if (data.success) {
        notifyCreditsChanged()
        const n = data.count ?? 0
        if (n > 0) {
          toast.success(
            `${n} entreprise${n > 1 ? 's' : ''} trouvee${n > 1 ? 's' : ''} et ajoutee${n > 1 ? 's' : ''}`,
            { id: tid, duration: 4000 },
          )
        } else {
          toast('Aucun lead trouve pour cette recherche', { id: tid, icon: '⚠️', duration: 5000 })
        }
        router.refresh()
      } else {
        toast.error(`Erreur Claude — ${data.error ?? 'Reessayer'}`, { id: tid, duration: 6000 })
      }
    } catch {
      toast.error('Erreur reseau — verifier la connexion', { id: tid, duration: 6000 })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Search input */}
      <div className="flex gap-3">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSearch(query)}
          placeholder="Ex: SaaS B2B qui recrutent un VP Sales en France"
          disabled={loading}
          className="flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] disabled:opacity-50 transition-all duration-200"
        />
        <button
          onClick={() => handleSearch(query)}
          disabled={loading || !query.trim()}
          className="flex items-center gap-2 rounded-xl bg-[var(--btn-primary-bg)] px-6 py-3 text-sm font-medium text-white transition-all duration-200 hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shadow-[0_4px_12px_rgba(139,92,246,0.25)] hover:shadow-[0_8px_20px_rgba(139,92,246,0.3)] hover:-translate-y-[1px] active:translate-y-0"
        >
          {loading ? (
            <>
              <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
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
              Claude recherche...
            </>
          ) : (
            'Rechercher'
          )}
        </button>
      </div>

      {/* Loading hint */}
      {loading && (
        <p className="text-sm text-[var(--text-tertiary)] animate-pulse-soft">
          Claude recherche sur le web et analyse les signaux... (10–20 secondes)
        </p>
      )}

      {/* Previous searches as pills */}
      {previousSearches.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <span className="text-xs text-[var(--text-tertiary)] self-center">Recent :</span>
          {previousSearches.map((s) => (
            <button
              key={s}
              onClick={() => handleSearch(s)}
              disabled={loading}
              className="rounded-full border border-[var(--border-color)] bg-[var(--bg-card)] px-3.5 py-1.5 text-xs text-[var(--text-secondary)] hover:border-[var(--violet-border)] hover:text-[var(--violet-text)] hover:bg-[var(--violet-bg)] transition-all duration-200 disabled:opacity-50"
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
