// ============================================
// Custom RSS URL Builder
// Génère une URL RSS Google News pour les SignalRule de type CUSTOM
// à partir de leurs keywords + geo.
// ============================================

import type { CustomParams } from './types'

// Mapping code geo → terme humain injecté dans la requête de recherche
// Cantons suisses, régions françaises, pays.
const GEO_KEYWORDS: Record<string, string> = {
  // Suisse
  CH: 'Suisse',
  VD: 'Vaud',
  GE: 'Genève',
  ZH: 'Zurich',
  BE: 'Berne',
  BS: 'Bâle',
  VS: 'Valais',
  NE: 'Neuchâtel',
  FR: 'Fribourg',
  JU: 'Jura',
  TI: 'Tessin',
  LU: 'Lucerne',
  // France (pays + régions principales)
  FR_COUNTRY: 'France',
  IDF: 'Paris',
  ARA: 'Auvergne-Rhône-Alpes',
  PACA: "Provence-Alpes-Côte d'Azur",
  NAQ: 'Nouvelle-Aquitaine',
  OCC: 'Occitanie',
  HDF: 'Hauts-de-France',
  GES: 'Grand Est',
  BFC: 'Bourgogne-Franche-Comté',
  BRE: 'Bretagne',
  PDL: 'Pays de la Loire',
  NOR: 'Normandie',
  CVL: 'Centre-Val de Loire',
}

// Paramètres hl/gl/ceid pour Google News en fonction de la geo principale
const GEO_TO_GOOGLE_NEWS: Record<string, { hl: string; gl: string; ceid: string }> = {
  CH: { hl: 'fr', gl: 'CH', ceid: 'CH:fr' },
  VD: { hl: 'fr', gl: 'CH', ceid: 'CH:fr' },
  GE: { hl: 'fr', gl: 'CH', ceid: 'CH:fr' },
  ZH: { hl: 'de', gl: 'CH', ceid: 'CH:de' },
  BE: { hl: 'de', gl: 'CH', ceid: 'CH:de' },
  BS: { hl: 'de', gl: 'CH', ceid: 'CH:de' },
  VS: { hl: 'fr', gl: 'CH', ceid: 'CH:fr' },
  NE: { hl: 'fr', gl: 'CH', ceid: 'CH:fr' },
  FR: { hl: 'fr', gl: 'CH', ceid: 'CH:fr' },
  JU: { hl: 'fr', gl: 'CH', ceid: 'CH:fr' },
  TI: { hl: 'it', gl: 'CH', ceid: 'CH:it' },
  LU: { hl: 'de', gl: 'CH', ceid: 'CH:de' },
  FR_COUNTRY: { hl: 'fr', gl: 'FR', ceid: 'FR:fr' },
  IDF: { hl: 'fr', gl: 'FR', ceid: 'FR:fr' },
  ARA: { hl: 'fr', gl: 'FR', ceid: 'FR:fr' },
  PACA: { hl: 'fr', gl: 'FR', ceid: 'FR:fr' },
  NAQ: { hl: 'fr', gl: 'FR', ceid: 'FR:fr' },
  OCC: { hl: 'fr', gl: 'FR', ceid: 'FR:fr' },
  HDF: { hl: 'fr', gl: 'FR', ceid: 'FR:fr' },
  GES: { hl: 'fr', gl: 'FR', ceid: 'FR:fr' },
  BFC: { hl: 'fr', gl: 'FR', ceid: 'FR:fr' },
  BRE: { hl: 'fr', gl: 'FR', ceid: 'FR:fr' },
  PDL: { hl: 'fr', gl: 'FR', ceid: 'FR:fr' },
  NOR: { hl: 'fr', gl: 'FR', ceid: 'FR:fr' },
  CVL: { hl: 'fr', gl: 'FR', ceid: 'FR:fr' },
}

const DEFAULT_GOOGLE_NEWS = { hl: 'fr', gl: 'CH', ceid: 'CH:fr' }

/**
 * Construit une URL RSS Google News pour une SignalRule de type CUSTOM.
 *
 * Exemple :
 *   params = { keywords: ["cyberattaque", "data breach"], geo: ["CH"] }
 *   → https://news.google.com/rss/search?q=%22cyberattaque%22+OR+%22data+breach%22+Suisse&hl=fr&gl=CH&ceid=CH:fr
 *
 * Logique :
 * 1. Chaque keyword est entouré de guillemets et URL-encodé, joints par " OR ".
 * 2. Les termes géographiques (via GEO_KEYWORDS) sont ajoutés à la fin de la query.
 * 3. mustContain est ajouté en AND, mustNotContain en exclusion ("-").
 * 4. hl/gl/ceid déterminés par la première geo présente (fallback Suisse/fr).
 */
export function buildCustomRssUrl(params: CustomParams): string {
  const keywords = (params.keywords ?? []).map((k) => k.trim()).filter(Boolean)
  const geo = (params.geo ?? []).map((g) => g.trim()).filter(Boolean)
  const mustContain = (params.mustContain ?? []).map((k) => k.trim()).filter(Boolean)
  const mustNotContain = (params.mustNotContain ?? []).map((k) => k.trim()).filter(Boolean)

  if (keywords.length === 0) {
    throw new Error('buildCustomRssUrl: au moins un keyword est requis')
  }

  // 1. Keywords → "kw1" OR "kw2" OR "kw3"
  const keywordsQuery =
    keywords.length === 1 ? `"${keywords[0]}"` : `(${keywords.map((k) => `"${k}"`).join(' OR ')})`

  // 2. Termes géographiques
  const geoTerms = geo
    .map((code) => GEO_KEYWORDS[code])
    .filter((term): term is string => Boolean(term))

  const geoQuery =
    geoTerms.length === 0
      ? ''
      : geoTerms.length === 1
        ? ` ${geoTerms[0]}`
        : ` (${geoTerms.map((t) => `"${t}"`).join(' OR ')})`

  // 3. mustContain / mustNotContain
  const mustContainQuery = mustContain.map((k) => ` "${k}"`).join('')
  const mustNotContainQuery = mustNotContain.map((k) => ` -"${k}"`).join('')

  const rawQuery = `${keywordsQuery}${geoQuery}${mustContainQuery}${mustNotContainQuery}`

  // 4. Locale Google News basée sur la première geo
  const firstGeo = geo[0]
  const locale = (firstGeo && GEO_TO_GOOGLE_NEWS[firstGeo]) || DEFAULT_GOOGLE_NEWS

  const params2 = new URLSearchParams({
    q: rawQuery,
    hl: locale.hl,
    gl: locale.gl,
    ceid: locale.ceid,
  })

  return `https://news.google.com/rss/search?${params2.toString()}`
}
