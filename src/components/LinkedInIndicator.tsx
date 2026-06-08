'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { onLinkedInChanged } from '@/lib/client/linkedin-events'

interface LinkedInUsageResponse {
  usedToday: number
  recommended: number
  salesNav: boolean
  warn: boolean
}

/**
 * Sidebar counter for outbound LinkedIn actions (search, profile view, etc.),
 * with a per-user daily recommendation (200 Classic / 400 Sales Nav). Cadence
 * sends are NOT counted here — they have their own anti-ban pipeline. Tooltip
 * explains that on hover.
 *
 * Refreshes on mount, on window focus, every 60s, and immediately after any
 * LinkedIn-touching action fires `notifyLinkedInChanged()`.
 */
export default function LinkedInIndicator() {
  const [data, setData] = useState<LinkedInUsageResponse | null>(null)

  useEffect(() => {
    let active = true
    const load = () => {
      fetch('/api/linkedin/usage')
        .then((r) => (r.ok ? r.json() : null))
        .then((d: LinkedInUsageResponse | null) => {
          if (active && d) setData(d)
        })
        .catch(() => {})
    }
    load()
    window.addEventListener('focus', load)
    const unsubscribe = onLinkedInChanged(load)
    const id = setInterval(load, 60000)
    return () => {
      active = false
      window.removeEventListener('focus', load)
      unsubscribe()
      clearInterval(id)
    }
  }, [])

  if (!data) return null

  const { usedToday, recommended, salesNav } = data
  const ratio = recommended > 0 ? usedToday / recommended : 0
  // gris < 60 %, ambre 60–80 %, orange 80–100 %, rouge au-delà
  const color =
    ratio >= 1
      ? 'text-red-400'
      : ratio >= 0.8
        ? 'text-orange-400'
        : ratio >= 0.6
          ? 'text-amber-400'
          : 'text-[var(--sidebar-text-active)]'

  return (
    <Link
      href="/settings/billing"
      title="Actions LinkedIn aujourd'hui (recherches, vues, imports). Hors envois de cadence, déjà cadrés séparément."
      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[12px] text-[var(--sidebar-text)] hover:text-white hover:bg-white/[0.04] transition-all duration-200"
    >
      <span className="flex items-center gap-1.5 font-medium">
        LinkedIn
        {salesNav && (
          <span className="rounded-full bg-blue-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-blue-300">
            Sales Nav
          </span>
        )}
      </span>
      <span className={`font-semibold tabular-nums ${color}`}>
        {usedToday.toLocaleString('fr-FR')} / {recommended.toLocaleString('fr-FR')}
      </span>
    </Link>
  )
}
