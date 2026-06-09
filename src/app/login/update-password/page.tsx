'use client'

import { useState } from 'react'
import { createSupabaseBrowserClient } from '@/lib/supabase-client'
import Link from 'next/link'

export default function UpdatePasswordPage() {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState('')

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

    const supabase = createSupabaseBrowserClient()
    const { error } = await supabase.auth.updateUser({ password })

    if (error) {
      setError('Erreur lors de la mise à jour. Le lien a peut-être expiré.')
    } else {
      setDone(true)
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
                Nouveau mot de passe
              </h1>
              <p className="text-xs text-[var(--text-tertiary)] mt-1">
                {done ? 'Mot de passe mis à jour' : 'Choisissez votre nouveau mot de passe'}
              </p>
            </div>
          </div>

          {done ? (
            <div className="space-y-4">
              <div className="rounded-lg border border-[var(--emerald-border)]/40 bg-[var(--emerald-bg)] px-4 py-3">
                <p className="text-xs text-[var(--emerald-text)]">
                  Votre mot de passe a été mis à jour. Vous pouvez maintenant vous connecter.
                </p>
              </div>
              <Link
                href="/login"
                className="block w-full rounded-xl bg-[var(--btn-primary-bg)] py-2.5 text-sm font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] text-center transition shadow-[0_4px_12px_rgba(139,92,246,0.25)]"
              >
                Se connecter
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Nouveau mot de passe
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
                {loading ? 'Mise à jour...' : 'Mettre à jour le mot de passe'}
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  )
}
