export interface FollowUpRule {
  followUpCount: number
  daysSinceLastAction: number
  status: string
  hasSignals: boolean
}

export interface FollowUpDecision {
  shouldFollowUp: boolean
  urgency: 'HIGH' | 'MEDIUM' | 'LOW'
  reason: string
  recommendedDelay: number
  suggestedApproach: string
}

const APPROACHES = [
  'Premier contact — présenter la valeur',
  'Relance douce — partager un insight marché',
  'Relance directe — proposer un call de 15 min',
  'Dernière tentative — breakup email',
  'Mettre en veille — reprendre dans 3 mois',
]

const BASE_DELAYS = [4, 7, 14, 21] // by followUpCount (4+ → 21)

export function computeFollowUpDecision(rule: FollowUpRule): FollowUpDecision {
  const { followUpCount, daysSinceLastAction, hasSignals } = rule

  const baseDelay = BASE_DELAYS[Math.min(followUpCount, BASE_DELAYS.length - 1)]
  const recommendedDelay = hasSignals ? Math.ceil(baseDelay / 2) : baseDelay

  const suggestedApproach = APPROACHES[Math.min(followUpCount, APPROACHES.length - 1)]

  const daysOverdue = daysSinceLastAction - recommendedDelay
  const isOverdue = daysOverdue > 0
  const isLateOverdue = daysOverdue > 2

  let urgency: 'HIGH' | 'MEDIUM' | 'LOW'
  let reason: string

  if (isLateOverdue && hasSignals) {
    urgency = 'HIGH'
    reason = `En retard de ${daysOverdue} jours avec signaux actifs`
  } else if (isOverdue || hasSignals) {
    urgency = 'MEDIUM'
    reason = isOverdue
      ? `En retard de ${daysOverdue} jour${daysOverdue > 1 ? 's' : ''}`
      : 'Signaux actifs détectés'
  } else {
    urgency = 'LOW'
    const daysLeft = recommendedDelay - daysSinceLastAction
    reason = `Relance recommandée dans ${daysLeft} jour${daysLeft > 1 ? 's' : ''}`
  }

  return {
    shouldFollowUp: isOverdue || hasSignals,
    urgency,
    reason,
    recommendedDelay,
    suggestedApproach,
  }
}
