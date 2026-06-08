/**
 * Industry and country normalization.
 *
 * Normalizes raw industry/country strings from multiple sources (LinkedIn,
 * brainstorm, NAF, manual input) into a clean, consistent set of categories.
 *
 * Called at write time so filter dropdowns always show clean values.
 */

// ── Normalized Industries (~25 categories) ───────────────────────────────────

export const NORMALIZED_INDUSTRIES = [
  'Logiciels & SaaS',
  'Services informatiques',
  'Intelligence artificielle',
  'Cybersecurite',
  'Fintech & Services financiers',
  'Banque & Assurance',
  'Sante & Medtech',
  'Industrie & Manufacturing',
  'Construction & BTP',
  'Energie & Environnement',
  'Transport & Logistique',
  'Immobilier',
  'Commerce & Distribution',
  'Hotellerie & Restauration',
  'Education & Formation',
  'Media & Communication',
  'Telecommunications',
  'Conseil & Services professionnels',
  'Ressources humaines',
  'Marketing & Publicite',
  'Juridique & Compliance',
  'Agriculture & Agroalimentaire',
  'Luxe & Horlogerie',
  'Administration publique',
  'Architecture & Design',
  'Culture & Arts',
  'Associations & ONG',
  'Autre',
] as const

// ── Industry mapping (lowercase key → normalized) ────────────────────────────

const INDUSTRY_MAP: Record<string, string> = {
  // Logiciels & SaaS
  'computer software': 'Logiciels & SaaS',
  computer_software: 'Logiciels & SaaS',
  'software development': 'Logiciels & SaaS',
  software: 'Logiciels & SaaS',
  logiciels: 'Logiciels & SaaS',
  logiciel: 'Logiciels & SaaS',
  saas: 'Logiciels & SaaS',
  'saas b2b': 'Logiciels & SaaS',
  internet: 'Logiciels & SaaS',
  'internet software & services': 'Logiciels & SaaS',

  // Services informatiques
  'information technology and services': 'Services informatiques',
  'information technology & services': 'Services informatiques',
  'it services': 'Services informatiques',
  'it services and it consulting': 'Services informatiques',
  'information technology': 'Services informatiques',
  'technology, information and internet': 'Services informatiques',
  'computer & network security': 'Services informatiques',
  'computer hardware': 'Services informatiques',
  computer_hardware: 'Services informatiques',
  'services informatiques': 'Services informatiques',
  informatique: 'Services informatiques',

  // Intelligence artificielle
  'artificial intelligence': 'Intelligence artificielle',
  ai: 'Intelligence artificielle',
  'intelligence artificielle': 'Intelligence artificielle',
  'machine learning': 'Intelligence artificielle',

  // Cybersecurite
  cybersecurite: 'Cybersecurite',
  cybersecurity: 'Cybersecurite',
  'computer and network security': 'Cybersecurite',
  'securite informatique': 'Cybersecurite',

  // Fintech & Services financiers
  'financial services': 'Fintech & Services financiers',
  financial_services: 'Fintech & Services financiers',
  fintech: 'Fintech & Services financiers',
  'services financiers': 'Fintech & Services financiers',
  finance: 'Fintech & Services financiers',
  'investment management': 'Fintech & Services financiers',
  'venture capital & private equity': 'Fintech & Services financiers',
  'capital markets': 'Fintech & Services financiers',
  'private equity': 'Fintech & Services financiers',

  // Banque & Assurance
  banking: 'Banque & Assurance',
  banque: 'Banque & Assurance',
  'banque privee': 'Banque & Assurance',
  'banque privee / private equity': 'Banque & Assurance',
  insurance: 'Banque & Assurance',
  assurance: 'Banque & Assurance',

  // Sante & Medtech
  'health care': 'Sante & Medtech',
  healthcare: 'Sante & Medtech',
  'hospital & health care': 'Sante & Medtech',
  'medical devices': 'Sante & Medtech',
  'medical device': 'Sante & Medtech',
  pharmaceuticals: 'Sante & Medtech',
  biotechnology: 'Sante & Medtech',
  biotech: 'Sante & Medtech',
  sante: 'Sante & Medtech',
  medtech: 'Sante & Medtech',
  pharmaceutical: 'Sante & Medtech',

  // Industrie & Manufacturing
  manufacturing: 'Industrie & Manufacturing',
  'industrial automation': 'Industrie & Manufacturing',
  machinery: 'Industrie & Manufacturing',
  automotive: 'Industrie & Manufacturing',
  aerospace: 'Industrie & Manufacturing',
  'aerospace / defense': 'Industrie & Manufacturing',
  'defense & space': 'Industrie & Manufacturing',
  chemicals: 'Industrie & Manufacturing',
  industrie: 'Industrie & Manufacturing',
  industriel: 'Industrie & Manufacturing',

  // Construction & BTP
  construction: 'Construction & BTP',
  'building materials': 'Construction & BTP',
  btp: 'Construction & BTP',
  'genie civil': 'Construction & BTP',

  // Energie & Environnement
  'oil & energy': 'Energie & Environnement',
  'renewables & environment': 'Energie & Environnement',
  utilities: 'Energie & Environnement',
  energie: 'Energie & Environnement',
  energy: 'Energie & Environnement',
  cleantech: 'Energie & Environnement',
  environnement: 'Energie & Environnement',

  // Transport & Logistique
  transportation: 'Transport & Logistique',
  'logistics and supply chain': 'Transport & Logistique',
  logistics: 'Transport & Logistique',
  'airlines and aviation': 'Transport & Logistique',
  'airlines/aviation': 'Transport & Logistique',
  aviation: 'Transport & Logistique',
  maritime: 'Transport & Logistique',
  transport: 'Transport & Logistique',
  logistique: 'Transport & Logistique',

  // Immobilier
  'real estate': 'Immobilier',
  immobilier: 'Immobilier',
  'commercial real estate': 'Immobilier',
  'promotion immobiliere': 'Immobilier',

  // Commerce & Distribution
  retail: 'Commerce & Distribution',
  wholesale: 'Commerce & Distribution',
  'consumer goods': 'Commerce & Distribution',
  'e-commerce': 'Commerce & Distribution',
  'food & beverages': 'Commerce & Distribution',
  'wine and spirits': 'Commerce & Distribution',
  commerce: 'Commerce & Distribution',
  distribution: 'Commerce & Distribution',

  // Hotellerie & Restauration
  hospitality: 'Hotellerie & Restauration',
  hotels: 'Hotellerie & Restauration',
  restaurants: 'Hotellerie & Restauration',
  'food production': 'Hotellerie & Restauration',
  hotellerie: 'Hotellerie & Restauration',
  restauration: 'Hotellerie & Restauration',
  'leisure, travel & tourism': 'Hotellerie & Restauration',

  // Education & Formation
  education: 'Education & Formation',
  'education management': 'Education & Formation',
  'higher education': 'Education & Formation',
  'e-learning': 'Education & Formation',
  formation: 'Education & Formation',
  enseignement: 'Education & Formation',

  // Media & Communication
  'media production': 'Media & Communication',
  media: 'Media & Communication',
  'online media': 'Media & Communication',
  publishing: 'Media & Communication',
  newspapers: 'Media & Communication',
  'broadcast media': 'Media & Communication',
  communication: 'Media & Communication',
  entertainment: 'Media & Communication',

  // Telecommunications
  telecommunications: 'Telecommunications',
  telecom: 'Telecommunications',
  wireless: 'Telecommunications',

  // Conseil & Services professionnels
  'management consulting': 'Conseil & Services professionnels',
  consulting: 'Conseil & Services professionnels',
  conseil: 'Conseil & Services professionnels',
  'conseil en technologie': 'Conseil & Services professionnels',
  'professional services': 'Conseil & Services professionnels',
  'business consulting and services': 'Conseil & Services professionnels',
  accounting: 'Conseil & Services professionnels',
  audit: 'Conseil & Services professionnels',

  // Ressources humaines
  'human resources': 'Ressources humaines',
  'staffing and recruiting': 'Ressources humaines',
  'staffing & recruiting': 'Ressources humaines',
  recruitment: 'Ressources humaines',
  recrutement: 'Ressources humaines',
  rh: 'Ressources humaines',

  // Marketing & Publicite
  'marketing and advertising': 'Marketing & Publicite',
  marketing: 'Marketing & Publicite',
  advertising: 'Marketing & Publicite',
  'public relations': 'Marketing & Publicite',
  publicite: 'Marketing & Publicite',
  adtech: 'Marketing & Publicite',
  'market research': 'Marketing & Publicite',

  // Juridique & Compliance
  'legal services': 'Juridique & Compliance',
  'law practice': 'Juridique & Compliance',
  juridique: 'Juridique & Compliance',
  legal: 'Juridique & Compliance',
  compliance: 'Juridique & Compliance',

  // Agriculture & Agroalimentaire
  agriculture: 'Agriculture & Agroalimentaire',
  farming: 'Agriculture & Agroalimentaire',
  'food & beverages manufacturing': 'Agriculture & Agroalimentaire',
  agroalimentaire: 'Agriculture & Agroalimentaire',

  // Luxe & Horlogerie
  'luxury goods & jewelry': 'Luxe & Horlogerie',
  luxury: 'Luxe & Horlogerie',
  horlogerie: 'Luxe & Horlogerie',
  watches: 'Luxe & Horlogerie',
  fashion: 'Luxe & Horlogerie',
  'apparel & fashion': 'Luxe & Horlogerie',
  luxe: 'Luxe & Horlogerie',

  // Administration publique
  'government administration': 'Administration publique',
  government: 'Administration publique',
  'administration publique': 'Administration publique',
  'public administration': 'Administration publique',
  collectivite: 'Administration publique',

  // Architecture & Design
  architecture: 'Architecture & Design',
  'architecture and planning': 'Architecture & Design',
  design: 'Architecture & Design',
  'graphic design': 'Architecture & Design',
  'interior design': 'Architecture & Design',

  // Culture & Arts
  arts: 'Culture & Arts',
  'museums and institutions': 'Culture & Arts',
  musee: 'Culture & Arts',
  "musee d'art": 'Culture & Arts',
  'performing arts': 'Culture & Arts',
  'fine art': 'Culture & Arts',
  culture: 'Culture & Arts',

  // Associations & ONG
  nonprofit: 'Associations & ONG',
  'non-profit': 'Associations & ONG',
  'civic & social organization': 'Associations & ONG',
  association: 'Associations & ONG',
  ong: 'Associations & ONG',
  ngo: 'Associations & ONG',
  'international affairs': 'Associations & ONG',

  // Additions from migration unmatched
  'deep tech': 'Logiciels & SaaS',
  'deep tech / innovation': 'Logiciels & SaaS',
  'quantum computing': 'Logiciels & SaaS',
  'photonics / deep tech': 'Logiciels & SaaS',
  'proptech / future of work': 'Immobilier',
  proptech: 'Immobilier',
  'space / iot satellites': 'Industrie & Manufacturing',
  'ia / vision par ordinateur': 'Intelligence artificielle',
  'defense tech / ai': 'Industrie & Manufacturing',
  'defense / drones ia': 'Industrie & Manufacturing',
  'defense / robotique / drones': 'Industrie & Manufacturing',
  'robotique / ia physique': 'Industrie & Manufacturing',
  'robots de manutention': 'Industrie & Manufacturing',
  'machines speciales et robotique': 'Industrie & Manufacturing',
  technologie: 'Services informatiques',
  'services numeriques': 'Services informatiques',
  'ai infrastructure / cloud computing': 'Services informatiques',
  'venture capital and private equity principals': 'Fintech & Services financiers',
  'capital-risque': 'Fintech & Services financiers',
  'capital-risque / investissement deeptech': 'Fintech & Services financiers',
  'gestion de fortune': 'Fintech & Services financiers',
  'hotellerie & mice': 'Hotellerie & Restauration',
  coworking: 'Immobilier',
  'coworking social': 'Immobilier',
  'coworking & flex office': 'Immobilier',
  'congres & evenementiel': 'Hotellerie & Restauration',
  'centres de congres': 'Hotellerie & Restauration',
  'organisation de foires, salons professionnels et congres': 'Hotellerie & Restauration',
  'patrimoine & evenementiel': 'Hotellerie & Restauration',
  "lieux d'exception": 'Hotellerie & Restauration',
  'travel tech': 'Hotellerie & Restauration',
  'menuiserie / pose & installation': 'Construction & BTP',
  'menuiserie / fenetres & fermetures': 'Construction & BTP',
  'menuiserie / renovation': 'Construction & BTP',
  'menuiserie / fenetres haute performance': 'Construction & BTP',
  'medtech / hardware': 'Sante & Medtech',
  'medtech / diagnostics': 'Sante & Medtech',
  'medtech / ophthalmology': 'Sante & Medtech',
  'sante & cliniques': 'Sante & Medtech',
  neurotechnologie: 'Sante & Medtech',
  cosmetiques: 'Commerce & Distribution',
  'droit des affaires': 'Juridique & Compliance',
  'droit des affaires / cabinet international': 'Juridique & Compliance',
  "cabinet d'avocats": 'Juridique & Compliance',
  'culture & musees': 'Culture & Arts',
  photographie: 'Culture & Arts',
  'streaming musical': 'Media & Communication',
  'jeux video / entertainment': 'Media & Communication',
  "agence de promotion de l'innovation": 'Administration publique',
  'think tank / politique economique': 'Administration publique',
  'organisations internationales': 'Administration publique',
  'institutions publiques': 'Administration publique',
  'enseignement superieur': 'Education & Formation',
  'education & bibliotheques': 'Education & Formation',
  'economie durable': 'Energie & Environnement',
  'greentech / renovation energetique': 'Energie & Environnement',
  'securite / videoprotection': 'Cybersecurite',
  'hr tech / recrutement': 'Ressources humaines',
  'services professionnels': 'Conseil & Services professionnels',
  mobilite: 'Transport & Logistique',
  'hardware / semiconductor cooling': 'Industrie & Manufacturing',
}

// Keyword-based fallback matching
const INDUSTRY_KEYWORDS: [string, string][] = [
  ['software', 'Logiciels & SaaS'],
  ['logiciel', 'Logiciels & SaaS'],
  ['saas', 'Logiciels & SaaS'],
  ['cyber', 'Cybersecurite'],
  ['securit', 'Cybersecurite'],
  ['fintech', 'Fintech & Services financiers'],
  ['financ', 'Fintech & Services financiers'],
  ['banque', 'Banque & Assurance'],
  ['bank', 'Banque & Assurance'],
  ['assur', 'Banque & Assurance'],
  ['insur', 'Banque & Assurance'],
  ['pharma', 'Sante & Medtech'],
  ['biotech', 'Sante & Medtech'],
  ['medic', 'Sante & Medtech'],
  ['health', 'Sante & Medtech'],
  ['sante', 'Sante & Medtech'],
  ['manufactur', 'Industrie & Manufacturing'],
  ['industr', 'Industrie & Manufacturing'],
  ['automat', 'Industrie & Manufacturing'],
  ['construct', 'Construction & BTP'],
  ['batiment', 'Construction & BTP'],
  ['energ', 'Energie & Environnement'],
  ['environ', 'Energie & Environnement'],
  ['clean', 'Energie & Environnement'],
  ['transport', 'Transport & Logistique'],
  ['logist', 'Transport & Logistique'],
  ['aviat', 'Transport & Logistique'],
  ['airline', 'Transport & Logistique'],
  ['immobil', 'Immobilier'],
  ['real estate', 'Immobilier'],
  ['retail', 'Commerce & Distribution'],
  ['commerc', 'Commerce & Distribution'],
  ['hotel', 'Hotellerie & Restauration'],
  ['hospit', 'Hotellerie & Restauration'],
  ['restaur', 'Hotellerie & Restauration'],
  ['tourism', 'Hotellerie & Restauration'],
  ['educat', 'Education & Formation'],
  ['formation', 'Education & Formation'],
  ['universit', 'Education & Formation'],
  ['ecole', 'Education & Formation'],
  ['media', 'Media & Communication'],
  ['publish', 'Media & Communication'],
  ['telecom', 'Telecommunications'],
  ['consult', 'Conseil & Services professionnels'],
  ['conseil', 'Conseil & Services professionnels'],
  ['recruit', 'Ressources humaines'],
  ['staffing', 'Ressources humaines'],
  ['human res', 'Ressources humaines'],
  ['market', 'Marketing & Publicite'],
  ['advertis', 'Marketing & Publicite'],
  ['publicit', 'Marketing & Publicite'],
  ['legal', 'Juridique & Compliance'],
  ['juridi', 'Juridique & Compliance'],
  ['law', 'Juridique & Compliance'],
  ['agri', 'Agriculture & Agroalimentaire'],
  ['aliment', 'Agriculture & Agroalimentaire'],
  ['luxe', 'Luxe & Horlogerie'],
  ['luxury', 'Luxe & Horlogerie'],
  ['horlog', 'Luxe & Horlogerie'],
  ['watch', 'Luxe & Horlogerie'],
  ['fashion', 'Luxe & Horlogerie'],
  ['gouvern', 'Administration publique'],
  ['govern', 'Administration publique'],
  ['public admin', 'Administration publique'],
  ['architect', 'Architecture & Design'],
  ['design', 'Architecture & Design'],
  ['musee', 'Culture & Arts'],
  ['museum', 'Culture & Arts'],
  ['art', 'Culture & Arts'],
  ['nonprofit', 'Associations & ONG'],
  ['non-profit', 'Associations & ONG'],
  ['association', 'Associations & ONG'],
]

/**
 * Normalize an industry string to one of the ~25 standard categories.
 * Returns the original string if no match found.
 */
export function normalizeIndustry(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  // Already normalized?
  if ((NORMALIZED_INDUSTRIES as readonly string[]).includes(trimmed)) return trimmed

  const lower = trimmed.toLowerCase()

  // Exact match
  if (INDUSTRY_MAP[lower]) return INDUSTRY_MAP[lower]

  // Strip common prefixes/suffixes and retry
  const cleaned = lower
    .replace(/\s*\/\s*/g, ' / ')
    .replace(/^(sector|secteur|industry)\s*:?\s*/i, '')
  if (INDUSTRY_MAP[cleaned]) return INDUSTRY_MAP[cleaned]

  // Keyword matching
  for (const [keyword, category] of INDUSTRY_KEYWORDS) {
    if (lower.includes(keyword)) return category
  }

  // No match — return original
  return trimmed
}

// ── Country Normalization ────────────────────────────────────────────────────

export const NORMALIZED_COUNTRIES = [
  'Suisse',
  'France',
  'Allemagne',
  'Italie',
  'Autriche',
  'Belgique',
  'Luxembourg',
  'Pays-Bas',
  'Royaume-Uni',
  'Espagne',
  'Portugal',
  'Etats-Unis',
  'Canada',
  'Irlande',
  'Suede',
  'Norvege',
  'Danemark',
  'Finlande',
  'Pologne',
  'Republique tcheque',
  'Roumanie',
  'Israel',
  'Singapour',
  'Japon',
  'Chine',
  'Inde',
  'Australie',
  'Bresil',
] as const

const COUNTRY_MAP: Record<string, string> = {
  // Suisse
  suisse: 'Suisse',
  switzerland: 'Suisse',
  ch: 'Suisse',
  swiss: 'Suisse',
  schweiz: 'Suisse',
  svizzera: 'Suisse',
  che: 'Suisse',
  // France
  france: 'France',
  fr: 'France',
  french: 'France',
  // Allemagne
  allemagne: 'Allemagne',
  germany: 'Allemagne',
  de: 'Allemagne',
  deutschland: 'Allemagne',
  deu: 'Allemagne',
  // Italie
  italie: 'Italie',
  italy: 'Italie',
  it: 'Italie',
  italia: 'Italie',
  // Autriche
  autriche: 'Autriche',
  austria: 'Autriche',
  at: 'Autriche',
  osterreich: 'Autriche',
  // Belgique
  belgique: 'Belgique',
  belgium: 'Belgique',
  be: 'Belgique',
  belgie: 'Belgique',
  // Luxembourg
  luxembourg: 'Luxembourg',
  lu: 'Luxembourg',
  // Pays-Bas
  'pays-bas': 'Pays-Bas',
  netherlands: 'Pays-Bas',
  nl: 'Pays-Bas',
  holland: 'Pays-Bas',
  nederland: 'Pays-Bas',
  // Royaume-Uni
  'royaume-uni': 'Royaume-Uni',
  'united kingdom': 'Royaume-Uni',
  uk: 'Royaume-Uni',
  gb: 'Royaume-Uni',
  'great britain': 'Royaume-Uni',
  england: 'Royaume-Uni',
  // Espagne
  espagne: 'Espagne',
  spain: 'Espagne',
  es: 'Espagne',
  espana: 'Espagne',
  // Portugal
  portugal: 'Portugal',
  pt: 'Portugal',
  // Etats-Unis
  'etats-unis': 'Etats-Unis',
  'united states': 'Etats-Unis',
  us: 'Etats-Unis',
  usa: 'Etats-Unis',
  'united states of america': 'Etats-Unis',
  // Canada
  canada: 'Canada',
  ca: 'Canada',
  // Irlande
  irlande: 'Irlande',
  ireland: 'Irlande',
  ie: 'Irlande',
  // Suede
  suede: 'Suede',
  sweden: 'Suede',
  se: 'Suede',
  sverige: 'Suede',
  // Norvege
  norvege: 'Norvege',
  norway: 'Norvege',
  no: 'Norvege',
  norge: 'Norvege',
  // Danemark
  danemark: 'Danemark',
  denmark: 'Danemark',
  dk: 'Danemark',
  danmark: 'Danemark',
  // Finlande
  finlande: 'Finlande',
  finland: 'Finlande',
  fi: 'Finlande',
  suomi: 'Finlande',
  // Pologne
  pologne: 'Pologne',
  poland: 'Pologne',
  pl: 'Pologne',
  polska: 'Pologne',
  // Republique tcheque
  'republique tcheque': 'Republique tcheque',
  'czech republic': 'Republique tcheque',
  czechia: 'Republique tcheque',
  cz: 'Republique tcheque',
  // Roumanie
  roumanie: 'Roumanie',
  romania: 'Roumanie',
  ro: 'Roumanie',
  // Israel
  israel: 'Israel',
  il: 'Israel',
  // Singapour
  singapour: 'Singapour',
  singapore: 'Singapour',
  sg: 'Singapour',
  // Japon
  japon: 'Japon',
  japan: 'Japon',
  jp: 'Japon',
  // Chine
  chine: 'Chine',
  china: 'Chine',
  cn: 'Chine',
  // Inde
  inde: 'Inde',
  india: 'Inde',
  in: 'Inde',
  // Australie
  australie: 'Australie',
  australia: 'Australie',
  au: 'Australie',
  // Bresil
  bresil: 'Bresil',
  brazil: 'Bresil',
  br: 'Bresil',
  brasil: 'Bresil',
  'sao paulo': 'Bresil',
  // Espagne extras
  madrid: 'Espagne',
  // Mexique
  mexico: 'Mexique',
  mexique: 'Mexique',
  mx: 'Mexique',
  // Lituanie
  lithuania: 'Lituanie',
  lituanie: 'Lituanie',
  lt: 'Lituanie',
  // Macedoine du Nord
  'north macedonia': 'Macedoine du Nord',
  macedoine: 'Macedoine du Nord',
  // Suisse — cantons/villes → Suisse
  lausanne: 'Suisse',
  vaud: 'Suisse',
  vd: 'Suisse',
  geneve: 'Suisse',
  geneva: 'Suisse',
  'geneva 12': 'Suisse',
  ge: 'Suisse',
  ne: 'Suisse',
  lonay: 'Suisse',
  'charrat-martigny': 'Suisse',
  // France — regions/villes → France
  bordeaux: 'France',
  bretagne: 'France',
  'roissy cdg': 'France',
  'rhone-alpes': 'France',
  'rhône-alpes': 'France',
  'france (hauts-de-france)': 'France',
  'france (alsace)': 'France',
  'france (region lyonnaise)': 'France',
  'france (région lyonnaise)': 'France',
  'france (wasquehal, nord)': 'France',
  // USA — etats → Etats-Unis
  california: 'Etats-Unis',
  massachusetts: 'Etats-Unis',
  ny: 'Etats-Unis',
  nc: 'Etats-Unis',
  // Canada — provinces
  ontario: 'Canada',
  // Inde — etats
  maharashtra: 'Inde',
}

/**
 * Normalize a country string.
 * Returns the original string if no match found.
 */
export function normalizeCountry(raw: string | null | undefined): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (!trimmed) return null

  // Already normalized?
  if ((NORMALIZED_COUNTRIES as readonly string[]).includes(trimmed)) return trimmed

  const lower = trimmed.toLowerCase()

  if (COUNTRY_MAP[lower]) return COUNTRY_MAP[lower]

  // No match — return original with capitalized first letter
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1)
}
