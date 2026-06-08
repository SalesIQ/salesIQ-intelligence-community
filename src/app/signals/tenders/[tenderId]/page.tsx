import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import PageHeader from '@/components/ui/PageHeader'
import { fetchSimapDetails } from '@/lib/tenders/simap-fetcher'
import TenderBuyerActions from './TenderBuyerActions'

export const dynamic = 'force-dynamic'

interface Props {
  params: Promise<{ tenderId: string }>
}

export default async function TenderDetailPage({ params }: Props) {
  const { tenderId } = await params
  const workspaceId = await requireWorkspaceId()

  let tender = await prisma.publicTender.findUnique({
    where: { id: tenderId },
  })
  if (!tender) notFound()

  // Lazy-load details for SIMAP tenders that don't have description yet.
  // Fetches from the detail API on first view, then caches in DB.
  if (tender.source === 'SIMAP' && !tender.description) {
    const raw = tender.rawData as Record<string, unknown> | null
    const projectId = (raw?.id as string) || null
    const publicationId = (raw?.publicationId as string) || tender.externalId

    if (projectId && publicationId) {
      const details = await fetchSimapDetails(projectId, publicationId)
      if (details) {
        const updateData: Record<string, unknown> = {}
        if (details.description) updateData.description = details.description
        if (details.cpvCodes.length > 0) updateData.cpvCodes = details.cpvCodes
        if (details.deadline) updateData.deadline = details.deadline
        if (details.contactName) updateData.contactName = details.contactName
        if (details.contactEmail) updateData.contactEmail = details.contactEmail
        if (details.contactPhone) updateData.contactPhone = details.contactPhone
        if (details.awardDate) updateData.awardDate = details.awardDate
        if (details.awardVendors) updateData.awardVendors = details.awardVendors
        if (details.numberOfBids) updateData.numberOfBids = details.numberOfBids

        if (Object.keys(updateData).length > 0) {
          tender = await prisma.publicTender.update({
            where: { id: tenderId },
            data: updateData,
          })
        }
      }
    }
  }

  // Parse award vendors from JSON column
  const vendors = (Array.isArray(tender.awardVendors) ? tender.awardVendors : []) as {
    name: string
    street?: string | null
    city?: string | null
    postalCode?: string | null
    canton?: string | null
    country?: string | null
    price?: number | null
    currency?: string | null
  }[]

  // Check if the buyer already exists in GlobalCompany / Lead
  const buyerGC = await prisma.globalCompany.findFirst({
    where: {
      name: { equals: tender.buyerName, mode: 'insensitive' },
      country: tender.buyerCountry === 'FRA' ? 'FR' : tender.buyerCountry,
    },
    select: { id: true },
  })

  let buyerLeadId: string | null = null
  if (buyerGC) {
    const lead = await prisma.lead.findFirst({
      where: { global_company_id: buyerGC.id, workspace_id: workspaceId },
      select: { id: true },
    })
    buyerLeadId = lead?.id || null
  }

  const sourceBadge: Record<string, { label: string; color: string }> = {
    BOAMP: {
      label: '🇫🇷 BOAMP (France)',
      color: 'border-[var(--blue-border)] bg-[var(--blue-bg)] text-[var(--blue-text)]',
    },
    SIMAP: {
      label: '🇨🇭 simap (Suisse)',
      color: 'border-[var(--red-border)] bg-[var(--red-bg)] text-[var(--red-text)]',
    },
    TED: {
      label: '🇪🇺 TED (Europe)',
      color: 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]',
    },
  }
  const source = sourceBadge[tender.source] || { label: tender.source, color: '' }

  const deadlineInfo = tender.deadline ? formatDeadline(tender.deadline) : null
  const isExpiring = deadlineInfo?.daysLeft !== undefined && deadlineInfo.daysLeft <= 7

  const statusLabel: Record<string, { label: string; color: string }> = {
    OPEN: {
      label: 'Ouvert',
      color: 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]',
    },
    CLOSED: {
      label: 'Fermé',
      color: 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-tertiary)]',
    },
    CANCELLED: {
      label: 'Annulé',
      color: 'border-[var(--red-border)] bg-[var(--red-bg)] text-[var(--red-text)]',
    },
    AWARDED: {
      label: 'Attribué',
      color: 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]',
    },
  }
  const status = statusLabel[tender.status] || statusLabel.OPEN

  return (
    <div className="min-h-screen bg-[var(--bg-page)]">
      <PageHeader
        title="Détail du marché public"
        backHref="/signals"
        backLabel="Retour aux signaux"
      />

      <div className="px-8 py-6">
        <div className="max-w-4xl mx-auto space-y-4">
          {/* Main card */}
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6">
            {/* Badges row */}
            <div className="flex items-center gap-2 mb-4 flex-wrap">
              <span
                className={`inline-flex items-center rounded-md border px-2.5 py-1 text-[11px] font-medium ${source.color}`}
              >
                {source.label}
              </span>
              <span
                className={`inline-flex items-center rounded-md border px-2.5 py-1 text-[11px] font-medium ${status.color}`}
              >
                {status.label}
              </span>
              {tender.buyerRegion && (
                <span className="inline-flex items-center rounded-md border border-[var(--border-color)] bg-[var(--bg-card-header)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]">
                  {tender.buyerRegion}
                </span>
              )}
            </div>

            {/* Title */}
            <h1 className="text-xl font-semibold text-[var(--text-primary)] mb-2">
              {tender.title}
            </h1>

            {/* Buyer */}
            <div className="mb-4">
              <div className="text-sm text-[var(--text-secondary)] font-medium">
                {tender.buyerName}
                {tender.buyerCountry && (
                  <span className="text-[var(--text-tertiary)]"> · {tender.buyerCountry}</span>
                )}
              </div>
              <div className="mt-2">
                <TenderBuyerActions
                  buyerName={tender.buyerName}
                  buyerCountry={tender.buyerCountry === 'FRA' ? 'FR' : tender.buyerCountry}
                  buyerRegion={tender.buyerRegion}
                  contactEmail={tender.contactEmail}
                  contactPhone={tender.contactPhone}
                  existingGlobalCompanyId={buyerGC?.id || null}
                  existingLeadId={buyerLeadId}
                />
              </div>
            </div>

            {/* Description */}
            {tender.description && (
              <div className="mt-4 pt-4 border-t border-[var(--border-color)]">
                <h2 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wide mb-2">
                  Description
                </h2>
                <p className="text-sm text-[var(--text-content)] whitespace-pre-wrap">
                  {tender.description}
                </p>
              </div>
            )}

            {/* Source link */}
            <div className="mt-6 pt-4 border-t border-[var(--border-color)]">
              <a
                href={tender.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] shadow-[0_4px_12px_rgba(139,92,246,0.25)] transition"
              >
                Voir l&apos;annonce officielle →
              </a>
            </div>
          </div>

          {/* Metadata grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Dates */}
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4">
              <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wide mb-3">
                Dates
              </h3>
              <div className="space-y-2 text-xs">
                <InfoRow label="Publié le" value={formatDate(tender.publishedAt)} />
                {tender.deadline && (
                  <InfoRow
                    label="Date limite"
                    value={formatDate(tender.deadline)}
                    highlight={isExpiring}
                  />
                )}
                {deadlineInfo && (
                  <InfoRow
                    label="Temps restant"
                    value={deadlineInfo.label}
                    highlight={isExpiring}
                  />
                )}
              </div>
            </div>

            {/* Budget */}
            {(tender.budgetMin !== null || tender.budgetMax !== null) && (
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4">
                <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wide mb-3">
                  Budget
                </h3>
                <div className="space-y-2 text-xs">
                  {tender.budgetMin !== null && (
                    <InfoRow
                      label="Estimation"
                      value={formatBudget(tender.budgetMin, tender.currency)}
                    />
                  )}
                  {tender.budgetMax !== null && tender.budgetMax !== tender.budgetMin && (
                    <InfoRow
                      label="Maximum"
                      value={formatBudget(tender.budgetMax, tender.currency)}
                    />
                  )}
                </div>
              </div>
            )}

            {/* CPV codes */}
            {tender.cpvCodes.length > 0 && (
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 md:col-span-2">
                <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wide mb-3">
                  Codes CPV ({tender.cpvCodes.length})
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {tender.cpvCodes.map((code) => (
                    <span
                      key={code}
                      className="inline-flex items-center rounded-md border border-[var(--border-color)] bg-[var(--bg-card-header)] px-2 py-1 text-[11px] font-mono text-[var(--text-secondary)]"
                    >
                      {code}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Category */}
            {tender.categoryLabel && (
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 md:col-span-2">
                <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wide mb-2">
                  Catégorie
                </h3>
                <p className="text-sm text-[var(--text-content)]">{tender.categoryLabel}</p>
              </div>
            )}

            {/* Contact adjudicateur */}
            {(tender.contactName || tender.contactEmail || tender.contactPhone) && (
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4">
                <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wide mb-3">
                  Contact adjudicateur
                </h3>
                <div className="space-y-2 text-xs">
                  {tender.contactName && <InfoRow label="Nom" value={tender.contactName} />}
                  {tender.contactEmail && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--text-tertiary)]">Email</span>
                      <a
                        href={`mailto:${tender.contactEmail}`}
                        className="font-medium text-[var(--indigo-text)] hover:underline truncate"
                      >
                        {tender.contactEmail}
                      </a>
                    </div>
                  )}
                  {tender.contactPhone && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--text-tertiary)]">Téléphone</span>
                      <a
                        href={`tel:${tender.contactPhone}`}
                        className="font-medium text-[var(--text-content)]"
                      >
                        {tender.contactPhone}
                      </a>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Adjudication — entreprises gagnantes */}
            {vendors.length > 0 && (
              <div
                className={`rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 ${tender.contactName || tender.contactEmail ? '' : 'md:col-span-2'}`}
              >
                <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wide mb-3">
                  Adjudication
                  {tender.numberOfBids && (
                    <span className="font-normal text-[var(--text-tertiary)]">
                      {' '}
                      · {tender.numberOfBids} soumission{tender.numberOfBids > 1 ? 's' : ''} reçue
                      {tender.numberOfBids > 1 ? 's' : ''}
                    </span>
                  )}
                </h3>
                {tender.awardDate && (
                  <p className="text-[11px] text-[var(--text-tertiary)] mb-3">
                    Décision le {formatDate(tender.awardDate)}
                  </p>
                )}
                <div className="space-y-3">
                  {vendors.map((v, i) => (
                    <div
                      key={i}
                      className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3"
                    >
                      <p className="text-sm font-medium text-[var(--text-primary)]">{v.name}</p>
                      {(v.street || v.city) && (
                        <p className="text-[11px] text-[var(--text-tertiary)] mt-1">
                          {[v.street, [v.postalCode, v.city].filter(Boolean).join(' '), v.canton]
                            .filter(Boolean)
                            .join(', ')}
                        </p>
                      )}
                      {v.price && (
                        <p className="text-xs font-medium text-[var(--emerald-text)] mt-1.5">
                          {formatBudget(v.price, (v.currency || 'CHF').toUpperCase())}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function InfoRow({
  label,
  value,
  highlight,
}: {
  label: string
  value: string
  highlight?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-[var(--text-tertiary)]">{label}</span>
      <span
        className={`font-medium ${highlight ? 'text-[var(--red-text)]' : 'text-[var(--text-content)]'}`}
      >
        {value}
      </span>
    </div>
  )
}

function formatDate(date: Date): string {
  return new Date(date).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  })
}

function formatBudget(amount: number, currency: string): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: currency || 'EUR',
    maximumFractionDigits: 0,
  }).format(amount)
}

function formatDeadline(date: Date): { label: string; daysLeft: number } {
  const now = new Date()
  const d = new Date(date)
  const daysLeft = Math.ceil((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
  if (daysLeft < 0) return { label: 'Deadline passée', daysLeft }
  if (daysLeft === 0) return { label: "Clôture aujourd'hui", daysLeft }
  if (daysLeft === 1) return { label: 'Clôture demain', daysLeft }
  if (daysLeft < 30) return { label: `${daysLeft} jours restants`, daysLeft }
  return { label: `${daysLeft} jours`, daysLeft }
}
