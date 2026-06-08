'use client'

import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'

function FlashInner() {
  const searchParams = useSearchParams()
  const success = searchParams.get('success')
  const error = searchParams.get('error')

  if (success === 'microsoft') {
    return (
      <div className="rounded-lg border border-[var(--emerald-border)] bg-[var(--emerald-bg)] px-4 py-3 text-xs text-[var(--emerald-text)]">
        Outlook connecté avec succès
      </div>
    )
  }

  if (success === 'linkedin') {
    return (
      <div className="rounded-lg border border-[var(--emerald-border)] bg-[var(--emerald-bg)] px-4 py-3 text-xs text-[var(--emerald-text)]">
        LinkedIn connecté avec succès
      </div>
    )
  }

  if (success === 'outlook_unipile') {
    return (
      <div className="rounded-lg border border-[var(--emerald-border)] bg-[var(--emerald-bg)] px-4 py-3 text-xs text-[var(--emerald-text)]">
        Tracking emails activé avec succès
      </div>
    )
  }

  if (error === 'microsoft') {
    return (
      <div className="rounded-lg border border-[var(--red-border)] bg-[var(--red-bg)] px-4 py-3 text-xs text-[var(--red-text)]">
        Connexion Outlook échouée — vérifiez la configuration Microsoft
      </div>
    )
  }

  if (error === 'microsoft_not_configured') {
    return (
      <div className="rounded-lg border border-[var(--orange-border)] bg-[var(--orange-bg)] px-4 py-3 text-xs text-[var(--orange-text)]">
        Microsoft OAuth non configuré
      </div>
    )
  }

  if (error === 'linkedin') {
    return (
      <div className="rounded-lg border border-[var(--red-border)] bg-[var(--red-bg)] px-4 py-3 text-xs text-[var(--red-text)]">
        Connexion LinkedIn échouée — réessayez
      </div>
    )
  }

  if (error === 'outlook') {
    return (
      <div className="rounded-lg border border-[var(--red-border)] bg-[var(--red-bg)] px-4 py-3 text-xs text-[var(--red-text)]">
        Connexion tracking email échouée — réessayez
      </div>
    )
  }

  if (error === 'unipile_not_configured') {
    return (
      <div className="rounded-lg border border-[var(--orange-border)] bg-[var(--orange-bg)] px-4 py-3 text-xs text-[var(--orange-text)]">
        Unipile non configuré — contactez l&apos;administrateur
      </div>
    )
  }

  if (error === 'email_already_connected') {
    return (
      <div className="rounded-lg border border-[var(--red-border)] bg-[var(--red-bg)] px-4 py-3 text-xs text-[var(--red-text)]">
        Un compte email est déjà connecté. Déconnectez-le d&apos;abord pour en connecter un autre.
      </div>
    )
  }

  return null
}

export default function ConnectionFlash() {
  return (
    <Suspense fallback={null}>
      <FlashInner />
    </Suspense>
  )
}
