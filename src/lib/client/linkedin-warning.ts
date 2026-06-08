'use client'

import toast from 'react-hot-toast'

/**
 * One-toast-per-day "you are approaching the LinkedIn daily limit" warning.
 *
 * Called once after any fetch that returns a `linkedinUsage` payload with
 * `warn: true`. Uses `localStorage` to remember "already warned today" so
 * the user isn't spammed across many calls in the same session.
 */
const STORAGE_KEY = 'salesiq.linkedin.warned-on'

function todayUTCDateKey(): string {
  const d = new Date()
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`
}

export function maybeWarnLinkedInBudget(usage: {
  warn?: boolean
  usedToday?: number
  recommended?: number
}): void {
  if (!usage?.warn || typeof window === 'undefined') return
  try {
    const lastWarnedOn = window.localStorage.getItem(STORAGE_KEY)
    const today = todayUTCDateKey()
    if (lastWarnedOn === today) return
    window.localStorage.setItem(STORAGE_KEY, today)
  } catch {
    // localStorage unavailable (private window, etc.) — fall through and toast anyway
  }
  const used = usage.usedToday ?? 0
  const rec = usage.recommended ?? 0
  toast(
    `Vous approchez du seuil quotidien recommandé LinkedIn (${used}/${rec}). Pour éviter un blocage de votre compte, ralentissez le rythme.`,
    { icon: '⚠️', duration: 8000 },
  )
}
