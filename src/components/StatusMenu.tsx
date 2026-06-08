'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

interface Props {
  leadId: string
}

export default function StatusMenu({ leadId }: Props) {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function updateStatus(status: string) {
    setOpen(false)
    setLoading(true)
    try {
      await fetch(`/api/leads/${leadId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      router.refresh()
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        disabled={loading}
        className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs text-[var(--text-content)] hover:bg-[var(--bg-input)] disabled:opacity-50 transition"
      >
        {loading ? '...' : 'Actions ▾'}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-20 mt-1 w-52 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] shadow-xl py-1 text-sm">
            <button
              onClick={() => updateStatus('contacted')}
              className="w-full px-4 py-2 text-left text-[var(--text-content)] hover:bg-[var(--bg-input)] transition"
            >
              Marquer comme contacté
            </button>
            <button
              onClick={() => updateStatus('in_discussion')}
              className="w-full px-4 py-2 text-left text-[var(--orange-text)] hover:bg-[var(--bg-input)] transition"
            >
              En discussion
            </button>
            <button
              onClick={() => updateStatus('won')}
              className="w-full px-4 py-2 text-left text-[var(--emerald-text)] hover:bg-[var(--bg-input)] transition"
            >
              Marquer comme gagné
            </button>
            <button
              onClick={() => updateStatus('lost')}
              className="w-full px-4 py-2 text-left text-[var(--text-tertiary)] hover:bg-[var(--bg-input)] transition"
            >
              Marquer comme perdu
            </button>
          </div>
        </>
      )}
    </div>
  )
}
