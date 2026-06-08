/**
 * Email pattern detection and generation.
 *
 * When Lusha finds an email for a contact, we detect the pattern (e.g. {first}.{last})
 * and store it on the lead. For subsequent contacts at the same company, we generate
 * the email directly without calling Lusha — saving credits.
 *
 * Only works for professional domains (not gmail, outlook, etc).
 */

// ── Personal/free email domains to exclude ───────────────────────────────────

const PERSONAL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'outlook.com',
  'outlook.fr',
  'outlook.de',
  'outlook.ch',
  'hotmail.com',
  'hotmail.fr',
  'hotmail.ch',
  'hotmail.de',
  'live.com',
  'live.fr',
  'yahoo.com',
  'yahoo.fr',
  'yahoo.de',
  'yahoo.ch',
  'icloud.com',
  'me.com',
  'mac.com',
  'protonmail.com',
  'proton.me',
  'pm.me',
  'aol.com',
  'gmx.com',
  'gmx.fr',
  'gmx.de',
  'gmx.ch',
  'mail.com',
  'yandex.com',
  'yandex.ru',
  'zoho.com',
  'free.fr',
  'orange.fr',
  'sfr.fr',
  'laposte.net',
  'wanadoo.fr',
  'bluewin.ch',
  'sunrise.ch',
  't-online.de',
  'web.de',
])

export function isPersonalDomain(domain: string): boolean {
  return PERSONAL_DOMAINS.has(domain.toLowerCase())
}

// ── Pattern definitions ──────────────────────────────────────────────────────

interface PatternDef {
  id: string
  label: string
  generate: (first: string, last: string) => string
}

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip accents
    .toLowerCase()
    .replace(/[^a-z]/g, '') // only letters
}

const PATTERNS: PatternDef[] = [
  // {prenom}.{nom}
  {
    id: '{first}.{last}',
    label: 'jean.dupont@',
    generate: (f, l) => `${normalize(f)}.${normalize(l)}`,
  },
  // {p}.{nom}
  {
    id: '{f}.{last}',
    label: 'j.dupont@',
    generate: (f, l) => `${normalize(f)[0]}.${normalize(l)}`,
  },
  // {prenom}{nom}
  {
    id: '{first}{last}',
    label: 'jeandupont@',
    generate: (f, l) => `${normalize(f)}${normalize(l)}`,
  },
  // {p}{nom}
  { id: '{f}{last}', label: 'jdupont@', generate: (f, l) => `${normalize(f)[0]}${normalize(l)}` },
  // {nom}.{prenom}
  {
    id: '{last}.{first}',
    label: 'dupont.jean@',
    generate: (f, l) => `${normalize(l)}.${normalize(f)}`,
  },
  // {nom}{prenom}
  {
    id: '{last}{first}',
    label: 'dupontjean@',
    generate: (f, l) => `${normalize(l)}${normalize(f)}`,
  },
  // {prenom}-{nom}
  {
    id: '{first}-{last}',
    label: 'jean-dupont@',
    generate: (f, l) => `${normalize(f)}-${normalize(l)}`,
  },
  // {nom}-{prenom}
  {
    id: '{last}-{first}',
    label: 'dupont-jean@',
    generate: (f, l) => `${normalize(l)}-${normalize(f)}`,
  },
  // {prenom}_{nom}
  {
    id: '{first}_{last}',
    label: 'jean_dupont@',
    generate: (f, l) => `${normalize(f)}_${normalize(l)}`,
  },
  // {p}-{nom}
  {
    id: '{f}-{last}',
    label: 'j-dupont@',
    generate: (f, l) => `${normalize(f)[0]}-${normalize(l)}`,
  },
  // {p}_{nom}
  {
    id: '{f}_{last}',
    label: 'j_dupont@',
    generate: (f, l) => `${normalize(f)[0]}_${normalize(l)}`,
  },
  // {nom}{p}
  { id: '{last}{f}', label: 'dupontj@', generate: (f, l) => `${normalize(l)}${normalize(f)[0]}` },
  // {nom}.{p}
  {
    id: '{last}.{f}',
    label: 'dupont.j@',
    generate: (f, l) => `${normalize(l)}.${normalize(f)[0]}`,
  },
  // {nom}_{p}
  {
    id: '{last}_{f}',
    label: 'dupont_j@',
    generate: (f, l) => `${normalize(l)}_${normalize(f)[0]}`,
  },
  // {nom}-{p}
  {
    id: '{last}-{f}',
    label: 'dupont-j@',
    generate: (f, l) => `${normalize(l)}-${normalize(f)[0]}`,
  },
  // {p}{n}
  { id: '{f}{l}', label: 'jd@', generate: (f, l) => `${normalize(f)[0]}${normalize(l)[0]}` },
  // {prenom}.{p_nom}
  { id: '{first}.{l}', label: 'jean.d@', generate: (f, l) => `${normalize(f)}.${normalize(l)[0]}` },
  // {prenom}
  { id: '{first}', label: 'jean@', generate: (f) => normalize(f) },
  // {nom}
  { id: '{last}', label: 'dupont@', generate: (_f, l) => normalize(l) },
]

// ── Detection ────────────────────────────────────────────────────────────────

/**
 * Detect the email pattern from a known email + first/last name.
 * Returns the pattern ID (e.g. "{first}.{last}") or null if no match.
 */
export function detectEmailPattern(
  email: string,
  firstName: string,
  lastName: string,
): string | null {
  if (!email || !firstName || !lastName) return null

  const [localPart, domain] = email.toLowerCase().split('@')
  if (!localPart || !domain) return null
  if (isPersonalDomain(domain)) return null

  for (const pattern of PATTERNS) {
    const generated = pattern.generate(firstName, lastName)
    if (generated === localPart) {
      return pattern.id
    }
  }

  return null
}

// ── Generation ───────────────────────────────────────────────────────────────

/**
 * Generate an email address from a pattern + name + domain.
 * Returns the generated email or null if inputs are insufficient.
 */
export function generateEmailFromPattern(
  patternId: string,
  firstName: string,
  lastName: string,
  domain: string,
): string | null {
  if (!firstName || !lastName || !domain || !patternId) return null

  const pattern = PATTERNS.find((p) => p.id === patternId)
  if (!pattern) return null

  const localPart = pattern.generate(firstName, lastName)
  if (!localPart) return null

  return `${localPart}@${domain.toLowerCase()}`
}
