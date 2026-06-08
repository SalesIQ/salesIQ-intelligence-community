'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import toast from 'react-hot-toast'
import Button from '@/components/ui/Button'

interface GlobalCompany {
  id: string
  name: string
  legalName: string | null
  domain: string | null
  country: string
  region: string | null
  city: string | null
  address: string | null
  industry: string | null
  description: string | null
  employeeCount: number | null
  employeeRange: string | null
  websiteUrl: string | null
  linkedinUrl: string | null
  phone: string | null
  foundedYear: number | null
  lastEnrichedAt: Date | string | null
  dataQuality: number
}

interface Props {
  company: GlobalCompany
  existingLeadId: string | null
}

/**
 * Shared company profile view. Read-only firmographic data from the global
 * table, with auto-enrichment on mount and an "Add to pipeline" action.
 *
 * Intentionally simple: no notes, no contacts, no CRM workflow. Those live
 * on the lead detail page (/crm/companies/[leadId]) once the user decides
 * to track this company in their pipeline.
 */
export default function GlobalCompanyDetail({ company: initial, existingLeadId }: Props) {
  const router = useRouter()
  const [company, setCompany] = useState(initial)
  const [enriching, setEnriching] = useState(false)
  const [adding, setAdding] = useState(false)

  // Auto-enrich on open. The endpoint checks freshness (isGlobalCompanyFresh)
  // and skips the Unipile call if this GC was enriched < 30 days ago, so
  // re-opening the page is cheap and doesn't burn anti-ban quota.
  useEffect(() => {
    let cancelled = false

    async function enrich() {
      setEnriching(true)
      try {
        const res = await fetch(`/api/global-companies/${initial.id}/enrich`, { method: 'POST' })
        const data = await res.json()
        if (cancelled) return

        if (data.success && data.enriched && Object.keys(data.enriched).length > 0) {
          // Re-fetch the GC to pick up the merged fields (the enrich endpoint
          // returns only what changed; easier to re-read than to patch client-side).
          const fresh = await fetch(`/api/global-companies/${initial.id}`)
          const freshData = await fresh.json()
          if (!cancelled && freshData.success && freshData.company) {
            setCompany(freshData.company)
          }
        }
      } catch (error) {
        console.error('[GlobalCompanyDetail] enrich error:', error)
      } finally {
        if (!cancelled) setEnriching(false)
      }
    }

    enrich()

    return () => {
      cancelled = true
    }
  }, [initial.id])

  async function handleAddToPipeline() {
    if (adding) return
    setAdding(true)
    try {
      const res = await fetch(`/api/global-companies/${initial.id}/add-to-pipeline`, {
        method: 'POST',
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        toast.error(data.error || "Erreur lors de l'ajout")
        return
      }
      if (data.alreadyExisted) {
        toast.success('Déjà dans votre pipeline')
      } else {
        toast.success('Ajouté au pipeline')
      }
      router.push(`/crm/companies/${data.leadId}`)
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setAdding(false)
    }
  }

  const displayDomain = company.domain || company.websiteUrl || null

  return (
    <div className="min-h-screen bg-[var(--bg-page)] px-6 py-8 text-[var(--text-primary)]">
      <div className="mx-auto max-w-4xl">
        {/* Breadcrumb */}
        <div className="mb-6">
          <Link
            href="/signals"
            className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]"
          >
            ← Retour
          </Link>
        </div>

        {/* Header */}
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl font-semibold text-[var(--text-primary)]">{company.name}</h1>
              {company.legalName && company.legalName !== company.name && (
                <p className="mt-1 text-sm text-[var(--text-tertiary)]">{company.legalName}</p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                {company.country && company.country !== 'UNKNOWN' && <span>{company.country}</span>}
                {company.city && <span>· {company.city}</span>}
                {company.industry && <span>· {company.industry}</span>}
                {company.employeeCount && <span>· {company.employeeCount} employés</span>}
                {!company.employeeCount && company.employeeRange && (
                  <span>· {company.employeeRange}</span>
                )}
                {company.foundedYear && <span>· Fondée en {company.foundedYear}</span>}
              </div>
            </div>

            <div className="shrink-0">
              {existingLeadId ? (
                <Button
                  variant="secondary"
                  onClick={() => router.push(`/crm/companies/${existingLeadId}`)}
                >
                  Voir dans le CRM
                </Button>
              ) : (
                <Button variant="primary" onClick={handleAddToPipeline} disabled={adding}>
                  {adding ? 'Ajout…' : '+ Ajouter au pipeline'}
                </Button>
              )}
            </div>
          </div>

          {enriching && <EnrichmentBar />}
        </div>

        {/* Contact / Web */}
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <InfoCard title="Contact">
            <InfoRow
              label="Téléphone"
              value={company.phone}
              loading={enriching && !company.phone}
            />
            <InfoRow
              label="Adresse"
              value={company.address}
              loading={enriching && !company.address}
            />
          </InfoCard>

          <InfoCard title="Web & Social">
            <InfoRow
              label="Site web"
              value={displayDomain}
              href={displayDomain ? `https://${displayDomain}` : null}
              loading={enriching && !displayDomain}
            />
            <InfoRow
              label="LinkedIn"
              value={company.linkedinUrl ? 'Profil LinkedIn' : null}
              href={company.linkedinUrl}
              loading={enriching && !company.linkedinUrl}
            />
          </InfoCard>
        </div>

        {/* Description */}
        {company.description && (
          <div className="mt-6 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
            <h2 className="mb-3 text-sm font-medium text-[var(--text-primary)]">Description</h2>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              {company.description}
            </p>
          </div>
        )}

        {/* Meta footer */}
        <div className="mt-6 flex items-center justify-between text-xs text-[var(--text-tertiary)]">
          <span>Qualité des données : {(company.dataQuality * 100).toFixed(0)}%</span>
          {company.lastEnrichedAt && (
            <span>
              Dernier enrichissement :{' '}
              {new Date(company.lastEnrichedAt).toLocaleDateString('fr-FR')}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}

function EnrichmentBar() {
  return (
    <div className="mt-4 overflow-hidden rounded-md border border-[var(--blue-border)] bg-[var(--blue-bg)]">
      <div className="flex items-center gap-2 px-3 py-2">
        <svg
          className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--blue-text)]"
          viewBox="0 0 24 24"
          fill="none"
        >
          <circle
            className="opacity-25"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="3"
          />
          <path
            className="opacity-75"
            fill="currentColor"
            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
          />
        </svg>
        <span className="text-xs text-[var(--blue-text)]">
          Recherche d&apos;informations en cours — LinkedIn, site web…
        </span>
      </div>
      <div className="relative h-0.5 w-full bg-[var(--blue-border)]">
        <div
          className="absolute h-full bg-[var(--blue-text)] opacity-50"
          style={{
            width: '40%',
            animation: 'indeterminate 1.5s ease-in-out infinite',
          }}
        />
        <style>{`
          @keyframes indeterminate {
            0% { left: -40%; }
            100% { left: 100%; }
          }
        `}</style>
      </div>
    </div>
  )
}

function InfoCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5">
      <h2 className="mb-3 text-sm font-medium text-[var(--text-primary)]">{title}</h2>
      <div className="space-y-2">{children}</div>
    </div>
  )
}

function InfoRow({
  label,
  value,
  href,
  loading,
}: {
  label: string
  value: string | null | undefined
  href?: string | null
  loading?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3 text-xs">
      <span className="text-[var(--text-tertiary)]">{label}</span>
      {loading ? (
        <div className="h-3 w-24 animate-pulse rounded bg-[var(--border-color)]" />
      ) : href && value ? (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          className="truncate text-[var(--text-primary)] hover:underline"
        >
          {value}
        </a>
      ) : (
        <span
          className={`truncate ${value ? 'text-[var(--text-primary)]' : 'text-[var(--text-tertiary)]'}`}
        >
          {value || '—'}
        </span>
      )}
    </div>
  )
}
