'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'

interface SearchResult {
  type: 'company' | 'contact' | 'cadence' | 'deal'
  id: string
  title: string
  subtitle: string | null
  href: string
}

const TYPE_LABELS: Record<string, { label: string; icon: string }> = {
  company: { label: 'Entreprise', icon: '🏢' },
  contact: { label: 'Contact', icon: '👤' },
  cadence: { label: 'Cadence', icon: '📨' },
  deal: { label: 'Deal', icon: '📊' },
}

export default function GlobalSearch() {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState(-1)
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const router = useRouter()

  // Debounced search
  useEffect(() => {
    if (query.length < 2) {
      setResults([])
      setOpen(false)
      return
    }
    setLoading(true)
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/search-global?q=${encodeURIComponent(query)}`)
        const data = await res.json()
        setResults(data.results || [])
        setOpen(true)
      } catch {
        setResults([])
      }
      setLoading(false)
    }, 250)
    return () => clearTimeout(timer)
  }, [query])

  // Close on click outside
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    if (open) document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  // Keyboard navigation
  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIndex((prev) => Math.min(prev + 1, results.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIndex((prev) => Math.max(prev - 1, 0))
    } else if (e.key === 'Enter' && selectedIndex >= 0 && results[selectedIndex]) {
      e.preventDefault()
      navigate(results[selectedIndex].href)
    } else if (e.key === 'Escape') {
      setOpen(false)
      inputRef.current?.blur()
    }
  }

  function navigate(href: string) {
    setOpen(false)
    setQuery('')
    setResults([])
    router.push(href)
  }

  return (
    <div className="relative px-3 mb-2" ref={panelRef}>
      <div className="relative">
        <svg
          className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--sidebar-icon)] pointer-events-none"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
          />
        </svg>
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setSelectedIndex(-1)
          }}
          onFocus={() => {
            if (results.length > 0) setOpen(true)
          }}
          onKeyDown={handleKeyDown}
          placeholder="Rechercher..."
          className="w-full rounded-xl border border-[var(--sidebar-border)] bg-white/[0.03] pl-9 pr-3 py-2 text-xs text-[var(--sidebar-text-hover)] placeholder-[var(--sidebar-icon)] outline-none focus:border-[var(--sidebar-text)] focus:bg-white/[0.05] transition-all duration-200"
        />
        {loading && (
          <svg
            className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 animate-spin text-[var(--sidebar-icon)]"
            viewBox="0 0 24 24"
            fill="none"
          >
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
        )}
      </div>

      {open && results.length > 0 && (
        <div className="absolute left-3 right-3 top-full mt-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card-solid)] shadow-2xl shadow-black/40 overflow-hidden z-50 animate-fade-in-down">
          {results.map((r, i) => (
            <button
              key={`${r.type}-${r.id}`}
              onClick={() => navigate(r.href)}
              onMouseEnter={() => setSelectedIndex(i)}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-left transition-colors duration-150 ${
                i === selectedIndex ? 'bg-[var(--bg-card-hover)]' : ''
              }`}
            >
              <span className="text-sm shrink-0">{TYPE_LABELS[r.type]?.icon || '•'}</span>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-[var(--text-primary)] truncate">{r.title}</p>
                {r.subtitle && (
                  <p className="text-[11px] text-[var(--text-tertiary)] truncate">{r.subtitle}</p>
                )}
              </div>
              <span className="text-[10px] text-[var(--text-tertiary)] shrink-0 font-medium">
                {TYPE_LABELS[r.type]?.label}
              </span>
            </button>
          ))}
        </div>
      )}

      {open && query.length >= 2 && results.length === 0 && !loading && (
        <div className="absolute left-3 right-3 top-full mt-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card-solid)] shadow-2xl shadow-black/40 px-4 py-5 z-50 animate-fade-in-down">
          <p className="text-xs text-[var(--text-tertiary)] text-center">
            Aucun resultat pour &quot;{query}&quot;
          </p>
        </div>
      )}
    </div>
  )
}
