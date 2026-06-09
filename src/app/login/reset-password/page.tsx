'use client'

import { useState } from 'react'
import { createSupabaseBrowserClient } from '@/lib/supabase-client'
import Link from 'next/link'

export default function ResetPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setLoading(true)

    const supabase = createSupabaseBrowserClient()
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/login/update-password`,
    })

    if (error) {
      setError("Erreur lors de l'envoi. Vérifiez votre email.")
    } else {
      setSent(true)
    }
    setLoading(false)
  }

  return (
    <main className="min-h-screen bg-[var(--bg-page)] flex items-center justify-center p-8">
      <div className="fixed inset-0 bg-gradient-to-br from-[var(--indigo-bg)] via-[var(--bg-page)] to-[var(--bg-page)] pointer-events-none" />

      <div className="relative w-full max-w-sm">
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] shadow-2xl shadow-black/10 p-8 backdrop-blur-sm space-y-6">
          <div className="text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-[var(--btn-primary-bg)] flex items-center justify-center mx-auto shadow-[0_4px_12px_rgba(139,92,246,0.25)]">
              <span className="text-white text-lg font-bold">S</span>
            </div>
            <div>
              <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                Réinitialiser le mot de passe
              </h1>
              <p className="text-xs text-[var(--text-tertiary)] mt-1">
                {sent
                  ? 'Vérifiez votre boîte mail'
                  : 'Entrez votre email pour recevoir un lien de réinitialisation'}
              </p>
            </div>
          </div>

          {sent ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-[var(--emerald-border)]/40 bg-[var(--emerald-bg)] px-4 py-3">
                <p className="text-xs text-[var(--emerald-text)]">
                  Un email de réinitialisation a été envoyé à{' '}
                  <span className="font-medium">{email}</span>. Cliquez sur le lien dans l'email
                  pour choisir un nouveau mot de passe.
                </p>
              </div>
              <Link
                href="/login"
                className="block w-full rounded-lg border border-[var(--border-color)] py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] text-center transition"
              >
                Retour à la connexion
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-1 focus:ring-[var(--focus-ring)] transition"
                  placeholder="votre@email.com"
                />
              </div>

              {error && (
                <p className="text-xs text-[var(--red-text)] bg-[var(--red-bg)] border border-[var(--red-border)]/40 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-[var(--btn-primary-bg)] py-2.5 text-sm font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-50 transition shadow-[0_4px_12px_rgba(139,92,246,0.25)]"
              >
                {loading ? 'Envoi...' : 'Envoyer le lien de réinitialisation'}
              </button>
            </form>
          )}
        </div>

        <div className="mt-6 text-center">
          <Link href="/login" className="text-[10px] text-[var(--indigo-text)] hover:underline">
            ← Retour à la connexion
          </Link>
        </div>
      </div>
    </main>
  )
}
