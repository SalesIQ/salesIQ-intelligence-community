import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import ConnectionCard from '@/components/ConnectionCard'
import ConnectionFlash from './ConnectionFlash'

export const dynamic = 'force-dynamic'

export default async function ConnectionsPage() {
  const { userId } = await requireUser()
  const connections = await prisma.oAuthConnection.findMany({
    where: { user_id: userId, is_active: true },
    select: { provider: true, email: true, account_id: true },
  })

  function getConnection(provider: string) {
    return connections.find((c) => c.provider === provider)
  }

  const linkedin = getConnection('linkedin_unipile')
  const microsoft = getConnection('microsoft')
  const outlookUnipile = getConnection('outlook_unipile')
  const googleGraph = getConnection('google')
  const gmailUnipile = getConnection('gmail_unipile')

  const hasEmailProvider = !!(microsoft || googleGraph)
  // Onboarding requirement: a LinkedIn account and an email account.
  const hasEmail = !!(microsoft || googleGraph || outlookUnipile)
  const onboardingComplete = !!linkedin && hasEmail

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <div className="border-b border-[var(--border-color)] px-8 py-4">
        <div className="max-w-2xl mx-auto">
          <Link
            href="/settings"
            className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
          >
            ← Paramètres
          </Link>
          <h1 className="text-lg font-bold mt-1">Connexions</h1>
          <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
            Connectez vos comptes pour envoyer des emails et messages LinkedIn depuis la plateforme.
          </p>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-8 py-8 space-y-8">
        <ConnectionFlash />

        {!onboardingComplete && (
          <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-4">
            <p className="text-sm font-medium text-amber-500">Finalisez votre configuration</p>
            <p className="text-xs text-[var(--text-tertiary)] mt-1">
              Connectez votre compte LinkedIn et un compte email pour accéder à SalesIQ.
              {!linkedin && ' Compte LinkedIn manquant.'}
              {!hasEmail && ' Compte email manquant.'}
            </p>
          </div>
        )}

        {/* LinkedIn */}
        <div>
          <p className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider mb-3">
            LinkedIn
          </p>
          <ConnectionCard
            provider="linkedin_unipile"
            title="LinkedIn"
            icon="💼"
            description="Invitations et messages LinkedIn"
            isConnected={!!linkedin}
            connectedEmail={
              linkedin?.email || (linkedin?.account_id ? 'Compte LinkedIn connecté' : null)
            }
          />
        </div>

        {/* Microsoft Outlook */}
        <div>
          <p className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider mb-3">
            Microsoft Outlook
          </p>
          <div className="space-y-3">
            <ConnectionCard
              provider="microsoft"
              title="Outlook — Email + Calendrier"
              icon="📧"
              description="Envoi d'emails et accès au calendrier via Microsoft Graph"
              isConnected={!!microsoft}
              connectedEmail={microsoft?.email}
              blockedBy={googleGraph ? 'Gmail' : null}
            />
          </div>
        </div>

        {/* Gmail */}
        <div>
          <p className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider mb-3">
            Gmail
          </p>
          <div className="space-y-3">
            <ConnectionCard
              provider="google"
              title="Gmail — Email + Calendrier"
              icon="📧"
              description="Envoi d'emails et accès au calendrier via Google"
              isConnected={!!googleGraph}
              connectedEmail={googleGraph?.email}
              blockedBy={microsoft ? 'Outlook' : null}
            />
          </div>
        </div>
      </div>
    </main>
  )
}
