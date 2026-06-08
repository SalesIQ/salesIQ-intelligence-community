/**
 * Route-level credit guard. Use in API route handlers after resolving the
 * workspace: if the workspace is out of credits, returns a ready 402 response
 * to send back; otherwise returns null and the handler proceeds.
 */
import { NextResponse } from 'next/server'
import {
  assertCredits,
  InsufficientCreditsError,
  TrialEndedError,
  type CreditType,
} from './service'

export async function checkCredits(
  workspaceId: string,
  type: CreditType,
  amount: number,
): Promise<NextResponse | null> {
  try {
    await assertCredits(workspaceId, type, amount)
    return null
  } catch (e) {
    if (e instanceof TrialEndedError) {
      return NextResponse.json({ error: 'trial_ended' }, { status: 402 })
    }
    if (e instanceof InsufficientCreditsError) {
      return NextResponse.json(
        { error: 'insufficient_credits', creditType: e.creditType },
        { status: 402 },
      )
    }
    throw e
  }
}
