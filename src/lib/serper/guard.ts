/**
 * Route-level Serper budget guard. Mirrors `credits/guard.ts`: if the
 * workspace has already hit the daily Serper cap, returns a ready 429
 * response; otherwise returns null and the handler proceeds.
 */
import { NextResponse } from 'next/server'
import { assertSerperBudget, SerperBudgetExceededError, SERPER_DAILY_CAP } from './budget'

export async function checkSerperBudget(workspaceId: string): Promise<NextResponse | null> {
  try {
    await assertSerperBudget(workspaceId)
    return null
  } catch (e) {
    if (e instanceof SerperBudgetExceededError) {
      return NextResponse.json(
        { error: 'serper_daily_cap', used: e.used, limit: SERPER_DAILY_CAP },
        { status: 429 },
      )
    }
    throw e
  }
}
