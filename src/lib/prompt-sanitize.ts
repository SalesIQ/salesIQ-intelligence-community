/**
 * Defenses against prompt injection in LLM calls.
 *
 * Threat model: untrusted user input flows into LLM prompts through fields like
 * `lead.company_name`, `lead.ai_summary`, `contact.job_title`, `signal.title`,
 * etc. Some of these are populated from third-party sources (LinkedIn profiles,
 * RSS feeds, scraped websites) that an attacker can influence.
 *
 * These helpers don't promise to defeat every clever injection — that's a
 * losing arms race — but they remove the easy footguns:
 *   - control characters that confuse the tokenizer
 *   - unbounded length that drains the context window
 *   - newlines in single-line fields that let an attacker fake a section break
 *   - prompt-section markers (e.g. "INSTRUCTIONS:") embedded in untrusted text
 *
 * Use {@link sanitizeShortField} for names, titles, single-line labels.
 * Use {@link sanitizeLongField} for summaries and free-text user inputs.
 * Use {@link sanitizeSignalList} for lists of detected signals.
 */

const DEFAULT_SHORT_MAX = 200
const DEFAULT_LONG_MAX = 2000
const TRUNCATION_MARKER = '…[truncated]'

// Strip ASCII control chars except \n \t \r. Includes null byte, BEL, etc.
const CONTROL_CHAR_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g

// Lines that look like prompt section headers an attacker might use to fake
// a new instruction block. We don't remove them — we neutralize the leading
// hash/colon so they no longer match the model's expected markers.
const SUSPICIOUS_HEADER_RE = /^\s*(?:#+|>|---|===|INSTRUCTIONS?|SYSTEM|ASSISTANT|USER)\s*:?/gim

function neutralizeControlChars(input: string): string {
  return input.replace(CONTROL_CHAR_RE, '')
}

function truncate(input: string, max: number): string {
  if (input.length <= max) return input
  return input.slice(0, max) + TRUNCATION_MARKER
}

function neutralizeFakeHeaders(input: string): string {
  return input.replace(SUSPICIOUS_HEADER_RE, (match) => `​${match}`)
}

/**
 * Sanitize a single-line untrusted field (name, title, country, industry, …).
 * Collapses whitespace to single spaces, strips control chars, truncates.
 */
export function sanitizeShortField(
  input: string | null | undefined,
  maxLength: number = DEFAULT_SHORT_MAX,
): string {
  if (input == null) return ''
  const stripped = neutralizeControlChars(input).replace(/\s+/g, ' ').trim()
  return truncate(stripped, maxLength)
}

/**
 * Sanitize a multi-line untrusted field (ai_summary, ai_reason, …).
 * Preserves newlines, strips other control chars, neutralizes fake section
 * headers, normalizes whitespace inside lines, truncates.
 */
export function sanitizeLongField(
  input: string | null | undefined,
  maxLength: number = DEFAULT_LONG_MAX,
): string {
  if (input == null) return ''
  const stripped = neutralizeControlChars(input)
  // Trim each line but keep newlines so paragraph structure survives.
  const lines = stripped.split('\n').map((line) => line.replace(/[\t ]+/g, ' ').replace(/ +$/g, ''))
  const joined = lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  const neutralized = neutralizeFakeHeaders(joined)
  return truncate(neutralized, maxLength)
}

/**
 * Sanitize a list of signal entries. Each entry is treated as a short field,
 * the overall list is capped to {@link maxItems}.
 */
export function sanitizeSignalList(
  signals: ReadonlyArray<{ type?: string | null; title?: string | null } | null | undefined>,
  maxItems = 20,
  maxItemLength = 200,
): string[] {
  if (!signals || signals.length === 0) return []
  return signals
    .filter((s): s is { type?: string | null; title?: string | null } => s != null)
    .slice(0, maxItems)
    .map((s) => {
      const type = sanitizeShortField(s.type, 60)
      const title = sanitizeShortField(s.title, maxItemLength - 60 - 3)
      return type && title ? `${type}: ${title}` : type || title
    })
    .filter((s) => s.length > 0)
}
