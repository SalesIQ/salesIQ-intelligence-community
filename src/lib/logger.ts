/**
 * Structured logger with optional debug gating.
 *
 * Conventions:
 *   - log(context, message, data?)       — informational, always shown
 *   - logDebug(context, message, data?)  — verbose, only when DEBUG env var matches
 *   - logWarn(context, message, data?)   — warnings, always shown
 *   - logError(context, error)           — errors with stack, always shown
 *
 * The DEBUG env var enables `logDebug` output for the contexts you list:
 *   DEBUG=*                 → all debug
 *   DEBUG=cadence,signals   → only those two
 *   (unset)                 → no debug output
 */

const DEBUG_MATCHERS = (() => {
  const raw = process.env.DEBUG ?? ''
  if (!raw) return null
  if (raw === '*') return '*' as const
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  )
})()

function isDebugEnabled(context: string): boolean {
  if (DEBUG_MATCHERS === null) return false
  if (DEBUG_MATCHERS === '*') return true
  return DEBUG_MATCHERS.has(context)
}

function format(data: unknown): string {
  return typeof data === 'string' ? data : JSON.stringify(data)
}

export function log(context: string, message: string, data?: unknown) {
  if (data !== undefined) {
    console.log(`[${context}] ${message}`, format(data))
  } else {
    console.log(`[${context}] ${message}`)
  }
}

export function logDebug(context: string, message: string, data?: unknown) {
  if (!isDebugEnabled(context)) return
  if (data !== undefined) {
    console.log(`[${context}] ${message}`, format(data))
  } else {
    console.log(`[${context}] ${message}`)
  }
}

export function logWarn(context: string, message: string, data?: unknown) {
  if (data !== undefined) {
    console.warn(`[${context}] WARN: ${message}`, format(data))
  } else {
    console.warn(`[${context}] WARN: ${message}`)
  }
}

export function logError(context: string, error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  const stack = error instanceof Error ? error.stack : undefined
  console.error(`[${context}] ERROR: ${message}`, stack ? `\n${stack}` : '')
}
