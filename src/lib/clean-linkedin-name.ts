/**
 * Clean LinkedIn display names by removing titles, degrees,
 * certifications, emojis, pronouns, and self-promo text.
 */

// Degrees & academic titles
const DEGREES = [
  'Ph\\.?D\\.?',
  'MBA',
  'MSc',
  'BSc',
  'M\\.?Sc\\.?',
  'B\\.?Sc\\.?',
  'M\\.?A\\.?',
  'B\\.?A\\.?',
  'M\\.?Eng\\.?',
  'B\\.?Eng\\.?',
  'LLM',
  'LLB',
  'MD',
  'DBA',
  'EdD',
  'MPA',
  'MPH',
  'MS',
  'BS',
  'EMBA',
  'DEA',
  'DESS',
  'DEES',
  'BTS',
  'DUT',
  'Ing\\.?',
  'Dipl\\.?',
]

// Professional certifications
const CERTIFICATIONS = [
  'PMP',
  'CFA',
  'CISSP',
  'CPA',
  'SHRM',
  'CISA',
  'CCNA',
  'CCNP',
  'AWS',
  'TOGAF',
  'ITIL',
  'CSM',
  'SAFe',
  'PSM',
  'PSPO',
  'CFP',
  'ACCA',
  'FRM',
  'PRINCE2',
]

// Honorific prefixes
const PREFIXES = ['Dr\\.?', 'Prof\\.?', 'Pr\\.?', 'Me\\.?', 'Maître', 'Sir', 'Dame', 'Ing\\.?']

// Pronouns in parentheses
const PRONOUNS_RE =
  /\(?\s*(?:he|him|she|her|they|them|il|elle|iel)\s*\/\s*(?:he|him|she|her|they|them|il|elle|iel)\s*\)?/gi

// Emojis and special unicode symbols
const EMOJI_RE =
  /[\u{1F300}-\u{1F9FF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{200D}\u{20E3}\u{E0020}-\u{E007F}\u{2702}-\u{27B0}\u{1F680}-\u{1F6FF}\u{1F900}-\u{1F9FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2194}-\u{2199}\u{21A9}-\u{21AA}\u{231A}-\u{231B}\u{2328}\u{23CF}\u{23E9}-\u{23F3}\u{23F8}-\u{23FA}\u{25AA}-\u{25AB}\u{25B6}\u{25C0}\u{25FB}-\u{25FE}\u{2614}-\u{2615}\u{2648}-\u{2653}\u{267F}\u{2693}\u{26A1}\u{26AA}-\u{26AB}\u{26BD}-\u{26BE}\u{26C4}-\u{26C5}\u{26CE}\u{26D4}\u{26EA}\u{26F2}-\u{26F3}\u{26F5}\u{26FA}\u{26FD}\u{2702}\u{2705}\u{2708}-\u{270D}\u{270F}\u{2712}\u{2714}\u{2716}\u{271D}\u{2721}\u{2728}\u{2733}-\u{2734}\u{2744}\u{2747}\u{274C}\u{274E}\u{2753}-\u{2755}\u{2757}\u{2763}-\u{2764}\u{2795}-\u{2797}\u{27A1}\u{27B0}\u{27BF}\u{2934}-\u{2935}\u{2B05}-\u{2B07}\u{2B1B}-\u{2B1C}\u{2B50}\u{2B55}\u{3030}\u{303D}\u{3297}\u{3299}\u{00A9}\u{00AE}\u{203C}\u{2049}\u{2122}\u{2139}]|\u{200D}[\u{2640}\u{2642}]/gu

// Text after separators (self-promo, taglines)
const SEPARATOR_PROMO_RE = /\s*[|–—•·►▶→]\s*.+$/

// Parenthesized/bracketed text (Open to work, hiring, etc.)
const PAREN_TEXT_RE = /\s*[(\[].+?[)\]]/g

export function cleanLinkedInName(rawName: string): string {
  if (!rawName) return ''

  let name = rawName.trim()

  // Remove emojis
  name = name.replace(EMOJI_RE, '')

  // Remove pronouns
  name = name.replace(PRONOUNS_RE, '')

  // Remove parenthesized/bracketed text
  name = name.replace(PAREN_TEXT_RE, '')

  // Remove text after separators (| - → etc.)
  name = name.replace(SEPARATOR_PROMO_RE, '')

  // Remove prefixes (Dr., Prof., etc.) at the start
  const prefixPattern = new RegExp(`^(?:${PREFIXES.join('|')})\\s+`, 'i')
  name = name.replace(prefixPattern, '')

  // Remove degrees and certifications (as standalone words, with optional commas)
  const suffixWords = [...DEGREES, ...CERTIFICATIONS]
  const suffixPattern = new RegExp(`[,\\s]+(?:${suffixWords.join('|')})(?:\\s|,|$)`, 'gi')
  // Apply multiple times to catch chains like ", MBA, PMP"
  name = name.replace(suffixPattern, ' ').replace(suffixPattern, ' ')

  // Remove trailing commas, dots, dashes
  name = name.replace(/[\s,.\-–—|]+$/, '')

  // Collapse whitespace
  name = name.replace(/\s+/g, ' ').trim()

  return name
}

/**
 * Split a cleaned full name into first and last name.
 */
export function splitName(fullName: string): { firstName: string | null; lastName: string | null } {
  const cleaned = cleanLinkedInName(fullName)
  if (!cleaned) return { firstName: null, lastName: null }

  const parts = cleaned.split(' ')
  return {
    firstName: parts[0] || null,
    lastName: parts.slice(1).join(' ') || null,
  }
}
