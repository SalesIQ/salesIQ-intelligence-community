'use client'

import { useState, useEffect, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { createSupabaseBrowserClient } from '@/lib/supabase-client'
import Link from 'next/link'

export default function SignupPage() {
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  )
}

function SignupForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [workspaceName, setWorkspaceName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const searchParams = useSearchParams()

  const inviteToken = searchParams.get('invite')
  const inviteEmail = searchParams.get('email')

  useEffect(() => {
    if (inviteEmail) setEmail(inviteEmail)
  }, [inviteEmail])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')

    if (password !== confirmPassword) {
      setError('Les mots de passe ne correspondent pas')
      return
    }

    if (password.length < 8) {
      setError('Le mot de passe doit contenir au moins 8 caractères')
      return
    }

    setLoading(true)

    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          workspaceName: workspaceName.trim() || undefined,
          inviteToken: inviteToken || undefined,
        }),
      })

      const data = await res.json()

      if (!res.ok) {
        setError(data.error || "Erreur lors de l'inscription")
        setLoading(false)
        return
      }

      // Auto-login after signup
      const supabase = createSupabaseBrowserClient()
      const { error: loginError } = await supabase.auth.signInWithPassword({ email, password })

      if (loginError) {
        setError('Compte créé mais connexion échouée. Connectez-vous manuellement.')
        setLoading(false)
        return
      }

      await new Promise((r) => setTimeout(r, 500))
      window.location.replace('/')
    } catch {
      setError('Erreur réseau')
      setLoading(false)
    }
  }

  return (
    <main className="min-h-screen bg-[var(--bg-page)] flex items-center justify-center p-8">
      <div className="fixed inset-0 bg-gradient-to-br from-[var(--indigo-bg)] via-[var(--bg-page)] to-[var(--bg-page)] pointer-events-none" />

      <div className="relative w-full max-w-sm">
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] shadow-2xl shadow-black/10 p-8 backdrop-blur-sm space-y-6">
          {/* Logo */}
          <div className="text-center space-y-3">
            <div className="w-12 h-12 rounded-xl bg-[var(--btn-primary-bg)] flex items-center justify-center mx-auto shadow-[0_4px_12px_rgba(139,92,246,0.25)]">
              <span className="text-white text-lg font-bold">S</span>
            </div>
            <div>
              <h1 className="text-xl font-semibold text-[var(--text-primary)]">
                {inviteToken ? 'Rejoindre un workspace' : 'Créer un compte'}
              </h1>
              <p className="text-xs text-[var(--text-tertiary)] mt-1">
                {inviteToken
                  ? 'Vous avez ete invite a rejoindre la plateforme'
                  : 'Creez votre workspace'}
              </p>
            </div>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {!inviteToken && (
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Nom du workspace{' '}
                  <span className="text-[var(--text-tertiary)] font-normal">(optionnel)</span>
                </label>
                <input
                  type="text"
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-1 focus:ring-[var(--focus-ring)] transition"
                  placeholder="Mon entreprise (laisser vide pour défaut)"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[var(--text-secondary)]">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                readOnly={!!inviteEmail}
                className={`w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-1 focus:ring-[var(--focus-ring)] transition ${inviteEmail ? 'opacity-60 cursor-not-allowed' : ''}`}
                placeholder="votre@email.com"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                Mot de passe
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-1 focus:ring-[var(--focus-ring)] transition"
                placeholder="Minimum 8 caractères"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                Confirmer le mot de passe
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-1 focus:ring-[var(--focus-ring)] transition"
                placeholder="••••••••"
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
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                  Création...
                </span>
              ) : inviteToken ? (
                'Rejoindre'
              ) : (
                'Créer mon workspace'
              )}
            </button>
          </form>
        </div>

        {/* Footer */}
        <div className="mt-6 text-center space-y-2">
          <p className="text-[10px] text-[var(--text-tertiary)]">
            Déjà un compte ?{' '}
            <Link href="/login" className="text-[var(--indigo-text)] hover:underline">
              Se connecter
            </Link>
          </p>
          <div className="flex items-center justify-center gap-1.5 text-[10px] text-[var(--text-tertiary)]">
            <svg
              className="w-3 h-3"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.5}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M16.5 10.5V6.75a4.5 4.5 0 10-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 002.25-2.25v-6.75a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v6.75a2.25 2.25 0 002.25 2.25z"
              />
            </svg>
            Connexion sécurisée via Supabase
          </div>
        </div>
      </div>
    </main>
  )
}
