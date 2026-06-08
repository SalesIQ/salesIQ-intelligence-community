// ============================================
// Quality guards for entity-extracted company names.
//
// The LLM entity extractor (Claude Haiku) sometimes returns non-names:
// pronouns, generic role descriptions, French definite-article phrases
// like "la société", truncated snippets, etc. These would pollute the
// global_companies table if we auto-created GlobalCompany records from
// them.
//
// This module gates auto-creation with heuristic filters. Callers that
// want to keep the unmatched fallback (PENDING_RESOLUTION flow) can still
// do so — guards only block auto-creation, not signal distribution.
// ============================================

/** Minimum extraction confidence required for auto-creation. */
export const MIN_EXTRACTION_CONFIDENCE = 0.6

/** Minimum length of the trimmed name. Shorter than this is always rejected. */
const MIN_NAME_LENGTH = 3

/**
 * Normalised generic terms that are NEVER a real company name on their own.
 * Checked after stripping leading articles (le/la/les/l'/the/der/die/das).
 * Case-insensitive, diacritics stripped.
 */
const GENERIC_BLOCKLIST = new Set<string>([
  'societe',
  'sociétés',
  'entreprise',
  'entreprises',
  'groupe',
  'startup',
  'startups',
  'scaleup',
  'pme',
  'fintech',
  'company',
  'companies',
  'corporation',
  'corp',
  'group',
  'business',
  'firm',
  'team',
  'they',
  'them',
  'their',
  'it',
  'he',
  'she',
  'ceo',
  'cto',
  'cfo',
  'coo',
  'founder',
  'employees',
  'directeur',
  'équipe',
  'equipe',
])

/**
 * Leading articles/determiners to strip before the blocklist check.
 * Order matters: longer first so "la société" becomes "société".
 */
const LEADING_ARTICLES = [
  'les ',
  'des ',
  'une ',
  'ces ',
  'son ',
  'sa ',
  "l'",
  'le ',
  'la ',
  'un ',
  'the ',
  'their ',
  'a ',
  'an ',
  'der ',
  'die ',
  'das ',
]

/**
 * Returns true if the name passes all quality checks and is safe to use
 * for auto-creating a GlobalCompany record.
 */
export function isNameAcceptable(name: string | null | undefined, confidence: number): boolean {
  if (!name) return false
  if (confidence < MIN_EXTRACTION_CONFIDENCE) return false

  const trimmed = name.trim()
  if (trimmed.length < MIN_NAME_LENGTH) return false

  // Must contain at least one capital letter (proper noun heuristic — a real
  // company name has at least one capitalised word).
  if (!/[A-ZÀ-Ü]/.test(trimmed)) return false

  // Normalise for blocklist check.
  const lowered = trimmed
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

  let stripped = lowered
  for (const article of LEADING_ARTICLES) {
    if (stripped.startsWith(article)) {
      stripped = stripped.slice(article.length).trim()
      break
    }
  }

  if (stripped.length < MIN_NAME_LENGTH) return false
  if (GENERIC_BLOCKLIST.has(stripped)) return false

  // Single word that is exactly a generic role word is also rejected
  // (e.g. "CEO", "Founder" on their own).
  const firstWord = stripped.split(/\s+/)[0]
  if (GENERIC_BLOCKLIST.has(firstWord) && !stripped.includes(' ')) return false

  return true
}
