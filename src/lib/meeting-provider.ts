export type MeetingProvider = 'teams' | 'meet'

const LABELS: Record<MeetingProvider, string> = {
  teams: 'Microsoft Teams',
  meet: 'Google Meet',
}

export function meetingProviderFromUrl(url?: string | null): MeetingProvider | null {
  if (!url) return null
  if (url.includes('teams.microsoft.com') || url.includes('teams.live.com')) return 'teams'
  if (url.includes('meet.google.com')) return 'meet'
  return null
}

export function meetingProviderFromEmail(
  provider: 'microsoft' | 'google' | null,
): MeetingProvider | null {
  if (provider === 'microsoft') return 'teams'
  if (provider === 'google') return 'meet'
  return null
}

export function meetingProviderLabel(provider?: MeetingProvider | null): string {
  return provider ? LABELS[provider] : 'visioconférence'
}
