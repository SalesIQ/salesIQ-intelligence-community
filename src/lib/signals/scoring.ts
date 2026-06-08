import { prisma } from '@/lib/prisma'

interface ScoreResult {
  intentScore: number
  signalCount: number
  thresholdReached: boolean
}

/**
 * Recalculate the intent score for a company within a workspace.
 * Based on signals from the last 30 days.
 * Upserts CompanySignalScore.
 */
export async function recalculateIntentScore(
  workspaceId: string,
  globalCompanyId: string,
): Promise<ScoreResult> {
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)

  // Get all recent signals for this company in this workspace
  const signals = await prisma.detectedSignal.findMany({
    where: {
      workspaceId,
      globalCompanyId,
      status: { in: ['NEW', 'RESOLVED', 'ACTED_ON'] },
      detectedAt: { gte: thirtyDaysAgo },
    },
    select: {
      scoreWeight: true,
      detectedAt: true,
    },
  })

  const intentScore = signals.reduce((sum, s) => sum + s.scoreWeight, 0)
  const signalCount = signals.length
  const lastSignalAt =
    signals.length > 0
      ? signals.reduce(
          (latest, s) => (s.detectedAt > latest ? s.detectedAt : latest),
          signals[0].detectedAt,
        )
      : null
  const thresholdReached = intentScore >= 70

  // Upsert the score
  await prisma.companySignalScore.upsert({
    where: {
      workspaceId_globalCompanyId: {
        workspaceId,
        globalCompanyId,
      },
    },
    update: {
      intentScore,
      signalCount,
      lastSignalAt,
      thresholdReached,
    },
    create: {
      workspaceId,
      globalCompanyId,
      intentScore,
      signalCount,
      lastSignalAt,
      thresholdReached,
    },
  })

  console.log(
    `[Scoring] ${workspaceId}/${globalCompanyId}: score=${intentScore}, signals=${signalCount}, threshold=${thresholdReached}`,
  )

  return { intentScore, signalCount, thresholdReached }
}
