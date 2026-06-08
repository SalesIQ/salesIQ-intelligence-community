'use client'

import { useState, useEffect } from 'react'
import toast from 'react-hot-toast'
import PageHeader from '@/components/ui/PageHeader'
import SignatureEditor from '@/components/SignatureEditor'

interface UserProfile {
  id: string
  email: string
  full_name: string
  role: string
  signature: string
}

interface Connection {
  id: string
  provider: string
  email: string | null
  account_id: string | null
  created_at: string
}

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrateur',
  sender: 'Expéditeur',
  viewer: 'Lecteur',
}

export default function ProfilePage() {
  const [profile, setProfile] = useState<UserProfile>({
    id: '',
    email: '',
    full_name: '',
    role: 'sender',
    signature: '',
  })
  const [connections, setConnections] = useState<Connection[]>([])
  const [saving, setSaving] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    fetch('/api/user/profile')
      .then((r) => r.json())
      .then((d) => {
        if (d.user) {
          setProfile({
            id: d.user.id,
            email: d.user.email || '',
            full_name: d.user.full_name || '',
            role: d.user.role || 'sender',
            signature: d.user.signature || '',
          })
          setConnections(d.user.connections || [])
        }
        setLoaded(true)
      })
  }, [])

  async function handleSave() {
    setSaving(true)
    try {
      const res = await fetch('/api/user/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ full_name: profile.full_name, signature: profile.signature }),
      })
      if (res.ok) {
        toast.success('Profil sauvegardé')
      } else {
        toast.error('Erreur lors de la sauvegarde')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setSaving(false)
    }
  }

  if (!loaded) {
    return (
      <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
        <PageHeader title="Mon profil" subtitle="Chargement..." />
      </main>
    )
  }

  const isSenderOrAdmin = profile.role === 'sender' || profile.role === 'admin'

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <PageHeader
        title="Mon profil"
        subtitle="Gérez vos informations personnelles et vos connexions"
      />

      <div className="max-w-2xl mx-auto px-8 py-8 space-y-8">
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] backdrop-blur-sm p-6 space-y-5">
          {/* Name */}
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">Nom complet</label>
            <input
              value={profile.full_name}
              onChange={(e) => setProfile((p) => ({ ...p, full_name: e.target.value }))}
              placeholder="Votre nom complet"
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)]"
            />
            <p className="text-[10px] text-[var(--text-tertiary)]">
              Utilisé pour identifier le commercial lors des appels et dans les cadences
            </p>
          </div>

          {/* Email (read-only) */}
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">Email</label>
            <input
              value={profile.email}
              readOnly
              className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-4 py-2.5 text-sm text-[var(--text-tertiary)] cursor-not-allowed"
            />
          </div>

          {/* Role (read-only) */}
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">Rôle</label>
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-4 py-2.5 text-sm text-[var(--text-tertiary)]">
              {ROLE_LABELS[profile.role] || profile.role}
            </div>
            <p className="text-[10px] text-[var(--text-tertiary)]">
              {profile.role === 'admin' && "Vous pouvez gérer le profil entreprise et l'équipe"}
              {profile.role === 'sender' && 'Vous pouvez envoyer des emails et messages LinkedIn'}
              {profile.role === 'viewer' && 'Accès en lecture seule à la plateforme'}
            </p>
          </div>

          {/* Signature (sender/admin only) */}
          {isSenderOrAdmin && (
            <div className="space-y-2">
              <label className="text-xs text-[var(--text-secondary)]">Signature email</label>
              <SignatureEditor
                value={profile.signature}
                onChange={(v) => setProfile((p) => ({ ...p, signature: v }))}
              />
              <p className="text-[10px] text-[var(--text-tertiary)]">
                Colle ta signature depuis Outlook ou Gmail — les images sont conservées
              </p>
            </div>
          )}

          <button
            onClick={handleSave}
            disabled={saving}
            className="w-full rounded-lg bg-[var(--btn-secondary-bg)] py-2.5 text-sm text-white font-medium hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
          >
            {saving ? 'Sauvegarde...' : 'Sauvegarder'}
          </button>
        </div>

        {/* Connections (sender/admin only) */}
        {isSenderOrAdmin && (
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] backdrop-blur-sm p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-base font-semibold tracking-tight font-[family-name:var(--font-outfit)] text-[var(--text-primary)]">
                  Mes connexions
                </p>
                <p className="text-sm text-[var(--text-tertiary)] mt-1">
                  Comptes LinkedIn et Email connectés pour l&apos;envoi
                </p>
              </div>
              <a
                href="/settings/connections"
                className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
              >
                Gérer les connexions
              </a>
            </div>

            {connections.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[var(--border-color)] p-4 text-center">
                <p className="text-xs text-[var(--text-tertiary)]">Aucune connexion active</p>
                <a
                  href="/settings/connections"
                  className="text-xs text-[var(--accent-text)] hover:underline mt-1 inline-block"
                >
                  Connecter un compte →
                </a>
              </div>
            ) : (
              <div className="space-y-2">
                {connections.map((conn) => (
                  <div
                    key={conn.id}
                    className="flex items-center gap-3 rounded-lg border border-[var(--border-color)] bg-[rgba(255,255,255,0.02)] px-4 py-3"
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${conn.provider === 'microsoft' ? 'bg-blue-400' : conn.provider === 'linkedin_unipile' ? 'bg-sky-400' : 'bg-emerald-400'}`}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium text-[var(--text-primary)]">
                        {conn.provider === 'microsoft'
                          ? 'Microsoft Outlook'
                          : conn.provider === 'linkedin_unipile'
                            ? 'LinkedIn'
                            : conn.provider}
                      </p>
                      {conn.email && (
                        <p className="text-[10px] text-[var(--text-tertiary)] truncate">
                          {conn.email}
                        </p>
                      )}
                    </div>
                    <span className="text-[10px] text-[var(--emerald-text)]">Connecté</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
