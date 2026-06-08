'use client'

/**
 * Lightweight client event bus for "credits changed".
 *
 * Credits are debited server-side the moment an AI/enrichment action finishes,
 * but the sidebar counter only refetches on mount / focus / every 60s — so the
 * displayed balance lagged. A credit-consuming action now calls
 * `notifyCreditsChanged()` on success; `CreditsIndicator` (and any other
 * balance display) listens via `onCreditsChanged()` and refetches immediately,
 * so the on-screen number drops live.
 */
const EVENT = 'credits:changed'

/** Fire after a successful credit-consuming action. */
export function notifyCreditsChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(EVENT))
  }
}

/** Subscribe to credit changes. Returns an unsubscribe function. */
export function onCreditsChanged(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener(EVENT, handler)
  return () => window.removeEventListener(EVENT, handler)
}
