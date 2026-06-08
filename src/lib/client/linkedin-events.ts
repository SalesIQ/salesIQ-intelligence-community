'use client'

/**
 * Lightweight client event bus for "LinkedIn action count changed".
 *
 * Every outbound Unipile action is recorded server-side, but the sidebar
 * counter only refetches on mount / focus / every 60s — so the displayed
 * total lagged after a search or import. A LinkedIn-touching client call
 * now fires `notifyLinkedInChanged()` on success; the indicator listens
 * via `onLinkedInChanged()` and refetches immediately.
 *
 * Calqué sur credits-events.ts pour rester cohérent.
 */
const EVENT = 'linkedin:changed'

/** Fire after a successful LinkedIn-touching action. */
export function notifyLinkedInChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(EVENT))
  }
}

/** Subscribe to LinkedIn counter changes. Returns an unsubscribe function. */
export function onLinkedInChanged(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener(EVENT, handler)
  return () => window.removeEventListener(EVENT, handler)
}
