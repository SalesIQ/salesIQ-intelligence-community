// ============================================
// Types partagés pour le module Signal Detection
// ============================================

// Paramètres structurés par type de signal (correspond au champ Json "parameters" de SignalRule)

export interface FundingParams {
  geo: string[] // ["CH", "VD", "FR_COUNTRY"]
  sectors: string[] // ["manufacturing", "software"]
}

export interface HiringKeyRoleParams {
  jobTitles: string[] // ["sales_director", "cto", "cmo"]
  geo: string[]
}

export interface NewExecutiveParams {
  roles: string[] // ["CEO", "directeur commercial", "CTO"]
  geo: string[]
}

export interface ExpansionParams {
  geo: string[]
  sectors: string[]
}

export interface MergerAcquisitionParams {
  geo: string[]
  sectors: string[]
}

export interface JobChangeParams {
  roles: string[] // Filtrer par type de rôle
}

export interface CustomParams {
  keywords: string[] // Mots-clés libres
  geo: string[]
  mustContain?: string[]
  mustNotContain?: string[]
}

export type SignalRuleParameters =
  | FundingParams
  | HiringKeyRoleParams
  | NewExecutiveParams
  | ExpansionParams
  | MergerAcquisitionParams
  | JobChangeParams
  | CustomParams

// Résultat brut d'un flux RSS parsé
export interface RawArticle {
  title: string
  snippet: string // description de l'article
  sourceUrl: string // lien vers l'article
  pubDate: Date
  sourceName: string // "Google News", "Startupticker", etc.
}

// Après extraction de l'entité
export interface ExtractedSignal {
  article: RawArticle
  detectedCompanyName: string | null
  signalType: string // FUNDING, HIRING_KEY_ROLE, etc.
  confidence: number // 0-1
  /** Country hints from the feed source (e.g. ['CH'] for Swiss feeds). Used for
   *  auto-creation of GlobalCompany records when matching fails. */
  feedGeo?: string[]
}

// Résultat du matching contre GlobalCompany
export interface MatchedSignal extends ExtractedSignal {
  globalCompanyId: string
  globalCompanyName: string
}
