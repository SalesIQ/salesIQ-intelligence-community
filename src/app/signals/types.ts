// Shared UI types for the signals module

export interface GlobalCompanyLite {
  id: string
  name: string
  domain: string | null
  country: string
  industry: string | null
}

export interface DetectedSignalItem {
  id: string
  workspaceId: string
  ruleId: string
  globalCompanyId: string | null
  signalType: string
  title: string
  summary: string | null
  sourceUrl: string | null
  detectedCompanyName: string | null
  scoreWeight: number
  status: string
  detectedAt: string
  globalCompany: GlobalCompanyLite | null
}

export interface SignalRuleItem {
  id: string
  name: string
  description: string | null
  mode: string
  signalType: string
  sourceType: string
  isActive: boolean
  parameters: Record<string, unknown>
  scoreWeight: number
  frequency: string
  lastRunAt: string | null
  nextRunAt: string
  createdAt: string
  _count?: { detectedSignals: number }
}

export interface SignalRuleTemplate {
  id: string
  name: string
  description: string
  signalType: string
  sourceType: string
  mode: string
  defaultParameters: Record<string, unknown>
  scoreWeight: number
  frequency: string
}

export interface PublicTenderItem {
  id: string
  externalId: string
  source: string
  title: string
  description: string | null
  sourceUrl: string
  buyerName: string
  buyerCountry: string
  buyerRegion: string | null
  cpvCodes: string[]
  categoryLabel: string | null
  budgetMin: number | null
  budgetMax: number | null
  currency: string
  publishedAt: string
  deadline: string | null
  language: string
  status: string
}

export interface PaginationInfo {
  page: number
  pageSize: number
  total: number
  totalPages: number
}

// ─── Signal type metadata ────────────────────────────────────────────────────

export interface SignalTypeConfig {
  label: string
  color: string // Tailwind classes with CSS variables for badge
  category: 'growth' | 'risk' | 'tender' | 'other'
}

export const SIGNAL_TYPE_CONFIG: Record<string, SignalTypeConfig> = {
  FUNDING: {
    label: 'Levée de fonds',
    color: 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]',
    category: 'growth',
  },
  HIRING_KEY_ROLE: {
    label: 'Recrutement clé',
    color: 'border-[var(--blue-border)] bg-[var(--blue-bg)] text-[var(--blue-text)]',
    category: 'growth',
  },
  NEW_EXECUTIVE: {
    label: 'Nouveau dirigeant',
    color: 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]',
    category: 'growth',
  },
  EXPANSION_SIGNAL: {
    label: 'Expansion',
    color: 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]',
    category: 'growth',
  },
  MERGER_ACQUISITION: {
    label: 'M&A',
    color: 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]',
    category: 'growth',
  },
  JOB_CHANGE: {
    label: 'Changement de poste',
    color: 'border-[var(--blue-border)] bg-[var(--blue-bg)] text-[var(--blue-text)]',
    category: 'growth',
  },
  CUSTOM: {
    label: 'Custom',
    color: 'border-[var(--orange-border)] bg-[var(--orange-bg)] text-[var(--orange-text)]',
    category: 'other',
  },
  DATA_BREACH: {
    label: 'Cyberattaque',
    color: 'border-[var(--red-border)] bg-[var(--red-bg)] text-[var(--red-text)]',
    category: 'risk',
  },
  REGULATORY_SANCTION: {
    label: 'Sanction RGPD',
    color: 'border-[var(--red-border)] bg-[var(--red-bg)] text-[var(--red-text)]',
    category: 'risk',
  },
  PROFIT_WARNING: {
    label: 'Profit warning',
    color: 'border-[var(--yellow-border)] bg-[var(--yellow-bg)] text-[var(--yellow-text)]',
    category: 'risk',
  },
  PARTNERSHIP: {
    label: 'Partenariat',
    color: 'border-[var(--blue-border)] bg-[var(--blue-bg)] text-[var(--blue-text)]',
    category: 'growth',
  },
  PUBLIC_TENDER: {
    label: "Appel d'offres",
    color: 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]',
    category: 'tender',
  },
}

export function getSignalTypeConfig(type: string): SignalTypeConfig {
  return (
    SIGNAL_TYPE_CONFIG[type] || {
      label: type,
      color: 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)]',
      category: 'other',
    }
  )
}

export const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  NEW: {
    label: 'Nouveau',
    color: 'border-[var(--blue-border)] bg-[var(--blue-bg)] text-[var(--blue-text)]',
  },
  PENDING_RESOLUTION: {
    label: 'À identifier',
    color: 'border-[var(--yellow-border)] bg-[var(--yellow-bg)] text-[var(--yellow-text)]',
  },
  RESOLVED: {
    label: 'Identifié',
    color: 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]',
  },
  ACTED_ON: {
    label: 'Traité',
    color: 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]',
  },
  DISMISSED: {
    label: 'Ignoré',
    color: 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-tertiary)]',
  },
}
