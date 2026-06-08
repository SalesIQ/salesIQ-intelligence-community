import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { getEmailProvider } from '@/lib/email'
import { meetingProviderFromEmail } from '@/lib/meeting-provider'
import { logError } from '@/lib/logger'

export async function GET() {
  try {
    const { userId } = await requireUser()
    const emailProvider = await getEmailProvider(userId)
    return NextResponse.json({ provider: meetingProviderFromEmail(emailProvider) })
  } catch (error) {
    logError('me-meeting-provider-get', error)
    return NextResponse.json({ provider: null })
  }
}
