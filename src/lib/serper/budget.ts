/**
 * Per-workspace daily ceiling on Serper.dev calls.
 *
 * Serper is billed per call (~€0.002). Each AI credit already over-recovers
 * its Serper cost (7×–75× margin), so this cap is *abuse protection*, not
 * cost recovery: it bounds the damage of a runaway script or a buggy loop.
 *
 * Source of truth: `api_usage_events` rows where `provider = 'serper'`.
 * `recordProviderCall()` writes one row per Serper call, so the count is
 * accurate and already indexed on `(workspace_id, created_at)`.
 *
 * Reset window: UTC midnight. Documented in the Terms of Service.
 */
import { prisma } from '@/lib/prisma'

/** Hard ceiling, applied to every workspace. 300/day = €0.60/day worst case. */
export const SERPER_DAILY_CAP = 300

export class SerperBudgetExceededError extends Error {
  constructor(
    public readonly used: number,
    public readonly limit: number,
  ) {
    super(`Serper daily cap reached (${used}/${limit})`)
    this.name = 'SerperBudgetExceededError'
  }
}

/** Returns the number of Serper calls this workspace has logged since UTC midnight. */
export async function getSerperUsageToday(workspaceId: string): Promise<number> {
  const startOfDay = new Date()
  startOfDay.setUTCHours(0, 0, 0, 0)
  const agg = await prisma.apiUsageEvent.aggregate({
    where: {
      workspace_id: workspaceId,
      provider: 'serper',
      created_at: { gte: startOfDay },
    },
    _sum: { units: true },
  })
  return agg._sum.units ?? 0
}

/**
 * Throws `SerperBudgetExceededError` if the workspace has already hit the
 * daily cap. Otherwise returns silently. Read-only — no side effects.
 */
export async function assertSerperBudget(workspaceId: string): Promise<void> {
  const used = await getSerperUsageToday(workspaceId)
  if (used >= SERPER_DAILY_CAP) {
    throw new SerperBudgetExceededError(used, SERPER_DAILY_CAP)
  }
}
