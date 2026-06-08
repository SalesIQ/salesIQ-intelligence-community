'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export default function AutoCompute() {
  const router = useRouter()

  useEffect(() => {
    const THROTTLE_MS = 30 * 60 * 1000 // 30 minutes
    const lastRun = Number(localStorage.getItem('followup_compute_at') ?? 0)
    if (Date.now() - lastRun < THROTTLE_MS) return

    localStorage.setItem('followup_compute_at', String(Date.now()))
    fetch('/api/follow-up/compute', { method: 'POST' })
      .then(() => router.refresh())
      .catch(() => {})
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return null
}
