/**
 * Cost rates for paid external APIs, and helpers to turn raw usage into a
 * euro cost. Rates come from rapport-pricing-final.md section 1.
 *
 * These power the metering ledger (ApiUsageEvent) — pure observability, used
 * to measure the real cost of a workspace before pricing decisions.
 */

/** Anthropic pricing, € per million tokens. Matched by model-name substring
 *  so date-suffixed model IDs (claude-haiku-4-5-20251001) still resolve. */
const CLAUDE_RATES = {
  haiku: { input: 1, output: 5 },
  sonnet: { input: 3, output: 15 },
} as const

/** € per unit for non-AI providers. Lusha is per credit; Serper per call;
 *  Dropcontact bills €0.02 only when an enrichment returns an email (billed on
 *  hit, not per submitted request). */
export const PROVIDER_UNIT_COST: Record<string, number> = {
  serper: 0.002,
  lusha: 0.081,
  dropcontact: 0.02,
}

/** Compute the € cost of one Claude call from its model and token counts. */
export function claudeCost(model: string, inputTokens: number, outputTokens: number): number {
  const rate = model.toLowerCase().includes('haiku') ? CLAUDE_RATES.haiku : CLAUDE_RATES.sonnet
  return (inputTokens / 1_000_000) * rate.input + (outputTokens / 1_000_000) * rate.output
}

/** Compute the € cost of `units` of a non-AI provider call. */
export function providerCost(provider: string, units: number): number {
  return (PROVIDER_UNIT_COST[provider] ?? 0) * Math.max(0, units)
}
