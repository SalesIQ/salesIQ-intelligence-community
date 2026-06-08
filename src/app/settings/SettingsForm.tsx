'use client'

import { useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { useTheme } from '@/components/ThemeProvider'

interface Props {
  workspaceId: string | null
  workspaceName: string
  userEmail: string
  userRole: string
  userCreatedAt: string
  workspacePlan: string
}

/** Map a raw workspace plan value to a user-facing French label. */
function planLabel(plan: string): string {
  switch (plan) {
    case 'trial':
      return 'Essai gratuit'
    case 'pro':
      return 'Pro'
    default:
      return 'Gratuit'
  }
}

export default function SettingsForm({
  workspaceName,
  userEmail,
  userRole,
  userCreatedAt,
  workspacePlan,
}: Props) {
  const { theme, setTheme } = useTheme()
  const [name, setName] = useState(workspaceName)
  const [savingName, setSavingName] = useState(false)

  async function handleSaveName() {
    if (!name.trim() || name.trim() === workspaceName) return
    setSavingName(true)
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success('Nom du workspace mis à jour')
      } else {
        toast.error(data.error ?? 'Erreur lors de la sauvegarde')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setSavingName(false)
    }
  }

  return (
    <div className="space-y-8">
      {/* User Profile */}
      <section className="rounded-2xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] backdrop-blur-sm p-6 space-y-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight font-[family-name:var(--font-outfit)] text-[var(--text-primary)]">
            Mon profil
          </h2>
          <p className="text-sm text-[var(--text-tertiary)] mt-1">
            Nom, signature email, connexions LinkedIn et Outlook
          </p>
        </div>
        <Link
          href="/settings/profile"
          className="inline-block rounded-lg border border-[var(--border-color)] px-4 py-2 text-sm text-[var(--text-content)] hover:bg-[var(--bg-input)] transition"
        >
          Mon profil →
        </Link>
      </section>
      {/* Workspace */}
      <section className="rounded-2xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] backdrop-blur-sm p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight font-[family-name:var(--font-outfit)] text-[var(--text-primary)]">
            Workspace
          </h2>
          <p className="text-sm text-[var(--text-tertiary)] mt-1">Informations générales</p>
        </div>
        <div className="space-y-2">
          <label className="text-xs text-[var(--text-secondary)]">Nom du workspace</label>
          <div className="flex gap-3">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)]"
            />
            <button
              onClick={handleSaveName}
              disabled={savingName || !name.trim()}
              className="rounded-lg bg-[var(--btn-secondary-bg)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 disabled:cursor-not-allowed transition"
            >
              {savingName ? 'Sauvegarde...' : 'Sauvegarder'}
            </button>
          </div>
        </div>
      </section>

      {/* Subscription & credits */}
      <section className="rounded-2xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] backdrop-blur-sm p-6 space-y-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight font-[family-name:var(--font-outfit)] text-[var(--text-primary)]">
            Abonnement &amp; crédits
          </h2>
          <p className="text-sm text-[var(--text-tertiary)] mt-1">
            Plan actuel : {planLabel(workspacePlan)} · Gérez votre abonnement, vos crédits et votre
            facturation
          </p>
        </div>
        <Link
          href="/settings/billing"
          className="inline-block rounded-lg border border-[var(--border-color)] px-4 py-2 text-sm text-[var(--text-content)] hover:bg-[var(--bg-input)] transition"
        >
          Gérer l&apos;abonnement →
        </Link>
      </section>

      {/* Theme */}
      <section className="rounded-2xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] backdrop-blur-sm p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight font-[family-name:var(--font-outfit)] text-[var(--text-primary)]">
            Apparence
          </h2>
          <p className="text-sm text-[var(--text-tertiary)] mt-1">
            Choisissez le thème de l&apos;interface
          </p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => setTheme('dark')}
            className={`flex-1 rounded-lg border px-4 py-3 text-sm font-medium transition ${
              theme === 'dark'
                ? 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]'
                : 'border-[var(--border-color)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            🌙 Dark
          </button>
          <button
            onClick={() => setTheme('light')}
            className={`flex-1 rounded-lg border px-4 py-3 text-sm font-medium transition ${
              theme === 'light'
                ? 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]'
                : 'border-[var(--border-color)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            ☀️ Light
          </button>
        </div>
      </section>

      {/* Sender Profile */}
      <section className="rounded-2xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] backdrop-blur-sm p-6 space-y-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight font-[family-name:var(--font-outfit)] text-[var(--text-primary)]">
            Profil Entreprise
          </h2>
          <p className="text-sm text-[var(--text-tertiary)] mt-1">
            Configurez votre entreprise et vos produits pour personnaliser les messages IA
          </p>
        </div>
        <Link
          href="/settings/sender-profile"
          className="inline-block rounded-lg border border-[var(--border-color)] px-4 py-2 text-sm text-[var(--text-content)] hover:bg-[var(--bg-input)] transition"
        >
          Configurer le profil →
        </Link>
      </section>

      {/* Team */}
      <section className="rounded-2xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] backdrop-blur-sm p-6 space-y-3">
        <div>
          <h2 className="text-base font-semibold tracking-tight font-[family-name:var(--font-outfit)] text-[var(--text-primary)]">
            Équipe
          </h2>
          <p className="text-sm text-[var(--text-tertiary)] mt-1">
            Gérez les membres et invitations de votre workspace
          </p>
        </div>
        <Link
          href="/settings/team"
          className="inline-block rounded-lg border border-[var(--border-color)] px-4 py-2 text-sm text-[var(--text-content)] hover:bg-[var(--bg-input)] transition"
        >
          Gérer l&apos;équipe →
        </Link>
      </section>

      {/* Connections — now accessible via Mon profil */}
    </div>
  )
}
