/**
 * Credit weighting for the SalesIQ Cloud plan.
 *
 * Credits are a billing abstraction, not a 1:1 € cost unit. Standard AI actions
 * cost 1 credit; heavy generative actions (brainstorm, signal search) cost 5.
 * The per-credit € cost averages ~€0.009 — the margin absorbs the variance.
 * See the pricing report for the rationale.
 */

/** AI credit cost per billable action. */
export const AI_CREDIT_COST = {
  brainstorm: 5,
  'signal-search': 5, // recherche par signaux IA
  'maps-search': 1,
  'lead-analysis': 1, // analyse de société (on-demand + per lead in bulk)
  'icp-rescore': 1,
  'lead-message': 1, // message classique
  'contact-message': 1, // message d'approche
  'email-reply': 1,
  'cadence-message': 1, // per generated cadence message
  'cadence-follow-up': 1,
} as const

export type AiAction = keyof typeof AI_CREDIT_COST

/** Enrichment credits per contact enriched (charged only when an email is found). */
export const ENRICH_CREDIT_COST = 1

/** Monthly allowance granted per seat on the Pro plan. */
export const ALLOCATION_PER_SEAT = {
  ai: 1000,
  enrichment: 60,
} as const
