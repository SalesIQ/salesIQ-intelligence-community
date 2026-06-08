'use client'

import { useState, useEffect, useCallback } from 'react'
import toast from 'react-hot-toast'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import Modal from '@/components/ui/Modal'
import { formatSeatPrice } from '@/lib/billing/format'

interface User {
  id: string
  email: string
  role: string
  is_active: boolean
  created_at: string
}

interface Invite {
  id: string
  email: string
  role: string
  token: string
  expires_at: string
  created_at: string
}

/** Billing context for the pre-invite confirmation, derived from /api/credits. */
interface Billing {
  cloud: boolean
  subscribed: boolean
  currency: 'eur' | 'chf'
  seatPrice: { eur: number; chf: number } | null
  trialActive: boolean
}

export default function TeamPage() {
  const [users, setUsers] = useState<User[]>([])
  const [invitations, setInvitations] = useState<Invite[]>([])
  const [workspace, setWorkspace] = useState<{ max_users: number; name: string } | null>(null)
  const [showInvite, setShowInvite] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState('viewer')
  const [inviting, setInviting] = useState(false)
  const [copiedLink, setCopiedLink] = useState<string | null>(null)
  const [billing, setBilling] = useState<Billing | null>(null)
  const [showConfirm, setShowConfirm] = useState(false)

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/settings/team')
      const data = await res.json()
      if (data.users) setUsers(data.users)
      if (data.invitations) setInvitations(data.invitations)
      if (data.workspace) setWorkspace(data.workspace)
    } catch {
      toast.error('Erreur de chargement')
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  // Billing state — drives the "this adds a paid seat" confirmation.
  useEffect(() => {
    fetch('/api/credits')
      .then((r) => r.json())
      .then((d) => {
        setBilling({
          cloud: !!d.cloud,
          subscribed: !!d.subscription?.subscribed,
          currency: d.subscription?.currency === 'chf' ? 'chf' : 'eur',
          seatPrice: d.seatPrice ?? null,
          trialActive: d.trial?.state === 'trial_active',
        })
      })
      .catch(() =>
        setBilling({
          cloud: false,
          subscribed: false,
          currency: 'eur',
          seatPrice: null,
          trialActive: false,
        }),
      )
  }, [])

  function handleInvite(e: React.FormEvent) {
    e.preventDefault()
    if (!inviteEmail.trim()) return
    // Cloud: confirm the billing impact before sending. Self-hosted: no
    // billing, send straight away.
    if (billing?.cloud) {
      setShowConfirm(true)
    } else {
      void sendInvite()
    }
  }

  async function sendInvite() {
    setInviting(true)
    try {
      const res = await fetch('/api/settings/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success('Invitation créée')
        // Copy link to clipboard
        if (data.invitation?.inviteLink) {
          await navigator.clipboard.writeText(data.invitation.inviteLink)
          toast.success("Lien d'invitation copié dans le presse-papier")
        }
        setInviteEmail('')
        setShowInvite(false)
        setShowConfirm(false)
        load()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setInviting(false)
    }
  }

  async function handleDelete(type: 'invitation' | 'user', id: string) {
    try {
      const res = await fetch('/api/settings/team', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, id }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success(
          type === 'invitation'
            ? 'Invitation révoquée'
            : `Utilisateur ${data.is_active ? 'réactivé' : 'désactivé'}`,
        )
        load()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    }
  }

  async function handleChangeRole(userId: string, newRole: string) {
    try {
      const res = await fetch('/api/settings/team', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, role: newRole }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success('Rôle mis à jour')
        load()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    }
  }

  async function copyInviteLink(token: string, email: string) {
    const baseUrl = window.location.origin
    const link = `${baseUrl}/signup?invite=${token}&email=${encodeURIComponent(email)}`
    await navigator.clipboard.writeText(link)
    setCopiedLink(token)
    toast.success('Lien copié')
    setTimeout(() => setCopiedLink(null), 2000)
  }

  const activeUsers = users.filter((u) => u.is_active).length

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <PageHeader
        title="Équipe"
        subtitle={
          workspace
            ? `${activeUsers} / ${workspace.max_users} membres · ${workspace.name}`
            : undefined
        }
      >
        <Button
          onClick={() => setShowInvite(!showInvite)}
          variant={showInvite ? 'secondary' : 'primary'}
        >
          {showInvite ? 'Annuler' : '+ Inviter'}
        </Button>
      </PageHeader>

      <div className="max-w-3xl mx-auto px-8 py-6 space-y-6">
        {/* Invite form */}
        {showInvite && (
          <form
            onSubmit={handleInvite}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-4"
          >
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Inviter un membre</h2>
            <div className="flex gap-3">
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="email@entreprise.com"
                required
                className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] transition"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value)}
                className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-content)] outline-none"
              >
                <option value="viewer">Lecteur</option>
                <option value="sender">Expéditeur</option>
                <option value="admin">Admin</option>
              </select>
              <Button type="submit" disabled={inviting}>
                {inviting ? 'Envoi...' : 'Inviter'}
              </Button>
            </div>
            <p className="text-[10px] text-[var(--text-tertiary)]">
              Un lien d&apos;invitation sera généré et copié. L&apos;invitation expire dans 7 jours.
            </p>
          </form>
        )}

        {/* Members */}
        <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] overflow-hidden">
          <div className="px-5 py-3 border-b border-[var(--border-color)]">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Membres</h2>
          </div>
          <div className="divide-y divide-[var(--border-color)]">
            {users.map((user) => (
              <div
                key={user.id}
                className={`flex items-center justify-between px-5 py-3 ${!user.is_active ? 'opacity-50' : ''}`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-full bg-[var(--indigo-bg)] border border-[var(--indigo-border)] flex items-center justify-center">
                    <span className="text-xs font-semibold text-[var(--indigo-text)]">
                      {user.email[0].toUpperCase()}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[var(--text-primary)]">{user.email}</p>
                    <p className="text-[10px] text-[var(--text-tertiary)]">
                      Membre depuis {new Date(user.created_at).toLocaleDateString('fr-FR')}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={user.role}
                    onChange={(e) => handleChangeRole(user.id, e.target.value)}
                    className="rounded-full border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)] outline-none cursor-pointer"
                  >
                    <option value="viewer">Lecteur</option>
                    <option value="sender">Expéditeur</option>
                    <option value="admin">Admin</option>
                  </select>
                  {!user.is_active && (
                    <span className="rounded-full border border-[var(--red-border)] bg-[var(--red-bg)] px-2 py-0.5 text-[10px] text-[var(--red-text)]">
                      Désactivé
                    </span>
                  )}
                  <button
                    onClick={() => handleDelete('user', user.id)}
                    className="text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition ml-2"
                  >
                    {user.is_active ? 'Désactiver' : 'Réactiver'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Pending invitations */}
        {invitations.length > 0 && (
          <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] overflow-hidden">
            <div className="px-5 py-3 border-b border-[var(--border-color)]">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Invitations en attente
              </h2>
            </div>
            <div className="divide-y divide-[var(--border-color)]">
              {invitations.map((inv) => (
                <div key={inv.id} className="flex items-center justify-between px-5 py-3">
                  <div>
                    <p className="text-sm text-[var(--text-primary)]">{inv.email}</p>
                    <p className="text-[10px] text-[var(--text-tertiary)]">
                      Expire le {new Date(inv.expires_at).toLocaleDateString('fr-FR')}
                      {' · '}
                      {inv.role === 'admin' ? 'Admin' : 'Membre'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => copyInviteLink(inv.token, inv.email)}
                      className="rounded border border-[var(--border-color)] px-2 py-1 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                    >
                      {copiedLink === inv.token ? '✓ Copié' : 'Copier le lien'}
                    </button>
                    <button
                      onClick={() => handleDelete('invitation', inv.id)}
                      className="text-[10px] text-[var(--red-text)] hover:underline"
                    >
                      Révoquer
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Pre-invite billing confirmation */}
      {billing && (
        <Modal
          open={showConfirm}
          onClose={() => setShowConfirm(false)}
          title="Confirmer l'invitation"
          footer={
            <>
              <Button variant="secondary" onClick={() => setShowConfirm(false)} disabled={inviting}>
                Annuler
              </Button>
              <Button onClick={() => sendInvite()} disabled={inviting}>
                {inviting ? 'Envoi...' : billing.subscribed ? 'Confirmer et inviter' : 'Inviter'}
              </Button>
            </>
          }
        >
          {billing.subscribed ? (
            <div className="space-y-2 text-sm text-[var(--text-secondary)]">
              <p>
                Inviter <strong className="text-[var(--text-primary)]">{inviteEmail.trim()}</strong>{' '}
                ajoute un siège payant à votre abonnement.
              </p>
              <p>
                {billing.seatPrice
                  ? `Coût : ${formatSeatPrice(billing.seatPrice[billing.currency], billing.currency)} HT / siège / mois`
                  : 'Un siège supplémentaire sera facturé'}
                , facturé au prorata dès que la personne accepte l&apos;invitation.
              </p>
            </div>
          ) : (
            <div className="space-y-2 text-sm text-[var(--text-secondary)]">
              <p>
                Inviter <strong className="text-[var(--text-primary)]">{inviteEmail.trim()}</strong>{' '}
                ajoute un membre à votre workspace.
              </p>
              <p>
                {billing.trialActive
                  ? 'Vous êtes en essai gratuit — aucune facturation pour le moment.'
                  : 'Aucune facturation immédiate.'}{' '}
                Chaque membre actif sera facturé un siège lorsque vous passerez à l&apos;abonnement.
              </p>
            </div>
          )}
        </Modal>
      )}
    </main>
  )
}
