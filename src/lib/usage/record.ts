/**
 * Records one paid-API call into the ApiUsageEvent ledger.
 *
 * Both helpers swallow their own errors: metering must never break the user
 * operation it is measuring. They are awaited (a ~10ms insert) so the event
 * is not lost to a serverless function returning before a detached promise
 * settles — accuracy of the cost data is the whole point.
 */
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { claudeCost, providerCost } from './cost'

/** Minimal shape of an Anthropic SDK message response — typed structurally so
 *  this module doesn't depend on the SDK. */
interface ClaudeResponseLike {
  model: string
  usage?: { input_tokens?: number; output_tokens?: number } | null
}

/**
 * Record one Anthropic Claude call. Reads token usage straight off the SDK
 * response. `operation` is a stable label (e.g. 'lead-summary').
 */
export async function recordClaudeCall(
  workspaceId: string,
  operation: string,
  response: ClaudeResponseLike,
): Promise<void> {
  try {
    const inputTokens = response.usage?.input_tokens ?? 0
    const outputTokens = response.usage?.output_tokens ?? 0
    await prisma.apiUsageEvent.create({
      data: {
        workspace_id: workspaceId,
        provider: 'anthropic',
        operation,
        model: response.model,
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        units: 1,
        cost_eur: claudeCost(response.model, inputTokens, outputTokens),
      },
    })
  } catch (e) {
    logError('usage-record-claude', e)
  }
}

/**
 * Record one non-AI provider call (Serper / Lusha / Dropcontact).
 * `units` = Serper calls made / Lusha credits / enrichment count.
 */
export async function recordProviderCall(
  workspaceId: string,
  provider: 'serper' | 'lusha' | 'dropcontact',
  operation: string,
  units: number,
): Promise<void> {
  if (units <= 0) return
  try {
    await prisma.apiUsageEvent.create({
      data: {
        workspace_id: workspaceId,
        provider,
        operation,
        units,
        cost_eur: providerCost(provider, units),
      },
    })
  } catch (e) {
    logError('usage-record-provider', e)
  }
}
