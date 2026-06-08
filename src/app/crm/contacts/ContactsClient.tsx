'use client'

import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import toast from 'react-hot-toast'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import AddToCadenceModal from '@/components/AddToCadenceModal'
import ImportContactsModal from '@/components/ImportContactsModal'
import ImportSalesNavigatorModal from '@/components/ImportSalesNavigatorModal'
import { notifyCreditsChanged } from '@/lib/client/credits-events'

interface Contact {
  id: string
  first_name: string | null
  last_name: string | null
  full_name: string | null
  job_title: string | null
  job_level: string | null
  department: string | null
  email: string | null
  direct_email: string | null
  phone: string | null
  personal_phone: string | null
  linkedin_url: string | null
  company_name: string | null
  lead: { id: string; company_name: string }
}

function bestContactEmail(c: Contact): string | null {
  return c.direct_email || c.email || null
}

function displayName(c: Contact): string {
  if (c.full_name) return c.full_name
  return [c.first_name, c.last_name].filter(Boolean).join(' ') || '—'
}

function enrichIndicator(c: Contact) {
  if (c.direct_email && (c.personal_phone || c.phone)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--emerald-text)]">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
        Enrichi
      </span>
    )
  }
  if (c.direct_email || c.personal_phone) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--orange-text)]">
        <span className="h-1.5 w-1.5 rounded-full bg-orange-400" />
        Partiel
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-tertiary)]">
      <span className="h-1.5 w-1.5 rounded-full bg-gray-500" />A enrichir
    </span>
  )
}

function Spinner() {
  return (
    <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

export default function ContactsClient({ contacts: initial }: { contacts: Contact[] }) {
  const router = useRouter()
  const [contacts, setContacts] = useState(initial)
  const [search, setSearch] = useState('')
  const [enrichFilter, setEnrichFilter] = useState<string>('all')
  const [enrichingIds, setEnrichingIds] = useState<Set<string>>(new Set())
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkDeleting, setBulkDeleting] = useState(false)
  const [showAddContact, setShowAddContact] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [showSalesNav, setShowSalesNav] = useState(false)
  const [showAddToCadence, setShowAddToCadence] = useState(false)
  const [addForm, setAddForm] = useState({
    full_name: '',
    job_title: '',
    email: '',
    phone: '',
    linkedin_url: '',
    leadId: '',
  })
  const [savingContact, setSavingContact] = useState(false)
  const [leads, setLeads] = useState<{ id: string; company_name: string }[]>([])
  const [leadsLoaded, setLeadsLoaded] = useState(false)

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAll() {
    const allSelected = filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id))
    if (allSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev)
        filtered.forEach((c) => next.delete(c.id))
        return next
      })
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev)
        filtered.forEach((c) => next.add(c.id))
        return next
      })
    }
  }

  async function bulkDelete() {
    if (!confirm(`Supprimer ${selectedIds.size} contact${selectedIds.size > 1 ? 's' : ''} ?`))
      return
    setBulkDeleting(true)
    try {
      const res = await fetch('/api/contacts/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: Array.from(selectedIds) }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success(
          `${data.deleted} contact${data.deleted > 1 ? 's' : ''} supprime${data.deleted > 1 ? 's' : ''}`,
        )
        setContacts((prev) => prev.filter((c) => !selectedIds.has(c.id)))
        setSelectedIds(new Set())
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setBulkDeleting(false)
    }
  }

  const filtered = useMemo(() => {
    const norm = (s: string) =>
      s
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
    return contacts.filter((c) => {
      if (search) {
        const q = norm(search)
        if (
          !norm(displayName(c)).includes(q) &&
          !norm(c.email || '').includes(q) &&
          !norm(c.company_name || '').includes(q)
        )
          return false
      }
      if (enrichFilter === 'enriched' && !(c.email && c.phone)) return false
      if (enrichFilter === 'partial' && !((c.email || c.phone) && !(c.email && c.phone)))
        return false
      if (enrichFilter === 'none' && (c.email || c.phone)) return false
      return true
    })
  }, [contacts, search, enrichFilter])

  function openAddContact() {
    setAddForm({ full_name: '', job_title: '', email: '', phone: '', linkedin_url: '', leadId: '' })
    setShowAddContact(true)
    if (!leadsLoaded) {
      fetch('/api/crm/companies-list')
        .then((r) => r.json())
        .then((d) => {
          setLeads(d.leads || [])
          setLeadsLoaded(true)
        })
        .catch(() => {})
    }
  }

  async function handleAddContact() {
    if (!addForm.full_name.trim() || !addForm.leadId) {
      toast.error('Nom et entreprise requis')
      return
    }
    setSavingContact(true)
    try {
      const res = await fetch(`/api/leads/${addForm.leadId}/create-contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...addForm, setPrimary: false }),
      })
      const data = await res.json()
      if (data.success) {
        const lead = leads.find((l) => l.id === addForm.leadId)
        setContacts((prev) => [
          ...prev,
          { ...data.contact, lead: { id: addForm.leadId, company_name: lead?.company_name || '' } },
        ])
        setShowAddContact(false)
        toast.success('Contact ajoute')
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setSavingContact(false)
    }
  }

  async function enrichContact(id: string) {
    setEnrichingIds((prev) => new Set([...prev, id]))
    try {
      const res = await fetch(`/api/contacts/${id}/enrich-dropcontact`, { method: 'POST' })
      const data = await res.json()
      if (data.success) {
        notifyCreditsChanged()
        setContacts((prev) =>
          prev.map((c) =>
            c.id === id
              ? { ...c, direct_email: data.email || c.direct_email, phone: data.phone || c.phone }
              : c,
          ),
        )
        if (data.email || data.phone) toast.success('Contact enrichi')
        else toast('Aucune donnee trouvee', { icon: '○' })
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setEnrichingIds((prev) => {
        const n = new Set(prev)
        n.delete(id)
        return n
      })
    }
  }

  function exportContactsCsv() {
    const headers = ['Nom', 'Titre', 'Entreprise', 'Email', 'Telephone', 'LinkedIn']
    const rows = filtered.map((c) => [
      displayName(c),
      c.job_title || '',
      c.lead.company_name,
      c.email || '',
      c.phone || '',
      c.linkedin_url || '',
    ])
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `contacts-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <PageHeader title="Contacts" subtitle={`${contacts.length} contacts dans le CRM`}>
        <Button variant="secondary" onClick={exportContactsCsv}>
          Exporter CSV
        </Button>
        <Button variant="secondary" onClick={() => setShowImport(true)}>
          Importer CSV
        </Button>
        <Button variant="secondary" onClick={() => setShowSalesNav(true)}>
          Importer Sales Navigator
        </Button>
        <Button onClick={openAddContact}>+ Ajouter un contact</Button>
      </PageHeader>

      <div className="max-w-7xl mx-auto px-8 py-8">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 mb-6">
          <input
            type="text"
            placeholder="Rechercher nom, email, entreprise..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-4 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] w-64 transition-all duration-200"
          />
          <select
            value={enrichFilter}
            onChange={(e) => setEnrichFilter(e.target.value)}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--text-content)] outline-none"
          >
            <option value="all">Tous</option>
            <option value="enriched">Enrichis</option>
            <option value="partial">Partiels</option>
            <option value="none">A enrichir</option>
          </select>
          <span className="text-xs text-[var(--text-tertiary)] ml-auto font-medium">
            {filtered.length} resultat{filtered.length > 1 ? 's' : ''}
          </span>
        </div>

        {/* Add contact form */}
        {showAddContact && (
          <div className="rounded-2xl border border-[var(--violet-border)] bg-[var(--violet-bg)] p-5 space-y-4 mb-6 animate-fade-in-up">
            <p className="text-sm font-semibold text-[var(--violet-text)] font-[family-name:var(--font-outfit)]">
              Nouveau contact
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Nom complet <span className="text-[var(--red-text)]">*</span>
                </label>
                <input
                  value={addForm.full_name}
                  onChange={(e) => setAddForm((p) => ({ ...p, full_name: e.target.value }))}
                  placeholder="Jean Dupont"
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] transition-all"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Entreprise <span className="text-[var(--red-text)]">*</span>
                </label>
                <select
                  value={addForm.leadId}
                  onChange={(e) => setAddForm((p) => ({ ...p, leadId: e.target.value }))}
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-content)] outline-none focus:border-[var(--focus-border)]"
                >
                  <option value="">— Selectionner —</option>
                  {leads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.company_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">Poste</label>
                <input
                  value={addForm.job_title}
                  onChange={(e) => setAddForm((p) => ({ ...p, job_title: e.target.value }))}
                  placeholder="CEO"
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] transition-all"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">Email</label>
                <input
                  type="email"
                  value={addForm.email}
                  onChange={(e) => setAddForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="jean@entreprise.com"
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] transition-all"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Telephone
                </label>
                <input
                  type="tel"
                  value={addForm.phone}
                  onChange={(e) => setAddForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="+41 79 123 45 67"
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] transition-all"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  LinkedIn URL
                </label>
                <input
                  type="url"
                  value={addForm.linkedin_url}
                  onChange={(e) => setAddForm((p) => ({ ...p, linkedin_url: e.target.value }))}
                  placeholder="https://linkedin.com/in/..."
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] transition-all"
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleAddContact}
                disabled={savingContact || !addForm.full_name.trim() || !addForm.leadId}
                className="rounded-xl bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-40 transition-all shadow-[0_4px_12px_rgba(139,92,246,0.25)]"
              >
                {savingContact ? 'Ajout...' : 'Ajouter'}
              </button>
              <button
                onClick={() => setShowAddContact(false)}
                className="rounded-xl border border-[var(--border-color)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
              >
                Annuler
              </button>
            </div>
          </div>
        )}

        {/* Selection bar */}
        {selectedIds.size > 0 && (
          <div className="flex items-center gap-3 rounded-xl border border-[var(--violet-border)] bg-[var(--violet-bg)] px-5 py-3 mb-5 animate-fade-in-up">
            <span className="text-sm font-medium text-[var(--violet-text)]">
              {selectedIds.size} selectionne{selectedIds.size > 1 ? 's' : ''}
            </span>
            <button
              onClick={() => setShowAddToCadence(true)}
              className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] transition-colors"
            >
              Ajouter a une cadence
            </button>
            <button
              onClick={bulkDelete}
              disabled={bulkDeleting}
              className="rounded-lg border border-[var(--red-border)] bg-[var(--red-bg)] px-3 py-1.5 text-xs font-medium text-[var(--red-text)] hover:brightness-110 disabled:opacity-50 transition"
            >
              {bulkDeleting ? 'Suppression...' : `Supprimer (${selectedIds.size})`}
            </button>
            <button
              onClick={() => setSelectedIds(new Set())}
              className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition-colors ml-auto"
            >
              Annuler
            </button>
          </div>
        )}

        {/* Table */}
        <div className="rounded-2xl border border-[var(--border-color)] overflow-hidden bg-[var(--bg-card)] backdrop-blur-sm">
          <table className="w-full text-sm table-fixed">
            <thead>
              <tr className="border-b-2 border-[var(--border-color)] text-left">
                <th className="px-4 py-3.5 w-10">
                  <input
                    type="checkbox"
                    checked={filtered.length > 0 && filtered.every((c) => selectedIds.has(c.id))}
                    onChange={toggleSelectAll}
                    className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer"
                  />
                </th>
                <th className="px-4 py-3.5 text-[11px] font-semibold text-[var(--text-tertiary)] uppercase tracking-[0.08em] w-[14%]">
                  Nom
                </th>
                <th className="px-4 py-3.5 text-[11px] font-semibold text-[var(--text-tertiary)] uppercase tracking-[0.08em] w-[14%]">
                  Titre
                </th>
                <th className="px-4 py-3.5 text-[11px] font-semibold text-[var(--text-tertiary)] uppercase tracking-[0.08em] w-[12%]">
                  Entreprise
                </th>
                <th className="px-4 py-3.5 text-[11px] font-semibold text-[var(--text-tertiary)] uppercase tracking-[0.08em] w-[20%]">
                  Email
                </th>
                <th className="px-4 py-3.5 text-[11px] font-semibold text-[var(--text-tertiary)] uppercase tracking-[0.08em] w-[13%]">
                  Telephone
                </th>
                <th className="px-4 py-3.5 text-[11px] font-semibold text-[var(--text-tertiary)] uppercase tracking-[0.08em] w-[7%]">
                  LinkedIn
                </th>
                <th className="px-4 py-3.5 text-[11px] font-semibold text-[var(--text-tertiary)] uppercase tracking-[0.08em]">
                  Statut
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c, i) => (
                <tr
                  key={c.id}
                  className={`group transition-all duration-150 ${selectedIds.has(c.id) ? 'bg-[var(--violet-bg)]' : i % 2 === 1 ? 'bg-[var(--bg-input)]/30' : ''} hover:bg-[var(--bg-card-hover)]`}
                >
                  <td className="px-4 py-3.5">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(c.id)}
                      onChange={() => toggleSelect(c.id)}
                      className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer"
                    />
                  </td>
                  <td className="px-4 py-3.5">
                    <Link href={`/crm/companies/${c.lead.id}?tab=contacts`} className="group/link">
                      <p className="font-medium text-[var(--text-primary)] text-sm truncate group-hover/link:text-[var(--accent-text)] transition-colors">
                        {displayName(c)}
                      </p>
                    </Link>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-[var(--text-secondary)] truncate">
                    {c.job_title || <span className="text-[var(--text-tertiary)]">—</span>}
                  </td>
                  <td className="px-4 py-3.5 truncate">
                    <Link
                      href={`/crm/companies/${c.lead.id}`}
                      className="text-xs text-[var(--accent-text)] hover:underline transition"
                    >
                      {c.lead.company_name}
                    </Link>
                  </td>
                  <td className="px-4 py-3.5">
                    {bestContactEmail(c) ? (
                      <button
                        onClick={() =>
                          navigator.clipboard
                            .writeText(bestContactEmail(c)!)
                            .then(() => toast.success('Copie'))
                        }
                        className={`text-xs font-mono truncate block max-w-full hover:text-[var(--accent-text)] transition-colors cursor-copy ${c.direct_email ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'}`}
                        title={bestContactEmail(c)!}
                      >
                        {bestContactEmail(c)}
                      </button>
                    ) : (
                      <span className="text-xs text-[var(--text-tertiary)]">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    {c.personal_phone || c.phone ? (
                      <button
                        onClick={() =>
                          navigator.clipboard
                            .writeText((c.personal_phone || c.phone)!)
                            .then(() => toast.success('Copie'))
                        }
                        className={`text-xs font-mono whitespace-nowrap hover:text-[var(--accent-text)] transition-colors cursor-copy ${c.personal_phone ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'}`}
                        title={c.personal_phone || c.phone || ''}
                      >
                        {c.personal_phone || c.phone}
                      </button>
                    ) : (
                      <span className="text-xs text-[var(--text-tertiary)]">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    {c.linkedin_url ? (
                      <a
                        href={c.linkedin_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-[var(--accent-text)] hover:underline"
                      >
                        Profil
                      </a>
                    ) : (
                      <span className="text-xs text-[var(--text-tertiary)]">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2 whitespace-nowrap">
                      {enrichIndicator(c)}
                      {(!c.direct_email || !c.personal_phone) && (
                        <button
                          onClick={() => enrichContact(c.id)}
                          disabled={enrichingIds.has(c.id)}
                          className="rounded-lg border border-[var(--border-color)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--accent-text)] hover:border-[var(--violet-border)] disabled:opacity-50 transition-all inline-flex items-center gap-1.5 opacity-0 group-hover:opacity-100"
                        >
                          {enrichingIds.has(c.id) ? (
                            <>
                              <Spinner /> Enrichissement...
                            </>
                          ) : (
                            'Enrichir'
                          )}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8}>
                    <EmptyState
                      icon="contacts"
                      title="Aucun contact trouve"
                      description="Ajoute des contacts manuellement ou recherche des decideurs via LinkedIn"
                      actionLabel="+ Ajouter un contact"
                      onAction={openAddContact}
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <AddToCadenceModal
        isOpen={showAddToCadence}
        onClose={() => setShowAddToCadence(false)}
        contactIds={Array.from(selectedIds)}
        onSuccess={() => setSelectedIds(new Set())}
      />
      <ImportContactsModal
        isOpen={showImport}
        onClose={() => setShowImport(false)}
        onImportComplete={() => router.refresh()}
      />
      <ImportSalesNavigatorModal
        isOpen={showSalesNav}
        onClose={() => setShowSalesNav(false)}
        onImportComplete={() => router.refresh()}
      />
    </main>
  )
}
