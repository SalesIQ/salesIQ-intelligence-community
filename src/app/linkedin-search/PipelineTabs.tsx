'use client'

import LeadActions from '@/components/LeadActions'

type Signal = {
  id: string
  type: string
  title: string
  description?: string | null
  source_url?: string | null
  detected_at: string
}

export type LinkedInLead = {
  id: string
  company_name: string
  domain: string | null
  country: string | null
  icp_score: number | null
  ai_summary: string | null
  saved_to_crm: boolean
  created_at: string
  isNew: boolean
  contact_count: number
  job_title: string
  job_location: string
  signals: Signal[]
}

interface Props {
  linkedInLeads: LinkedInLead[]
}

function daysSince(iso: string): string {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24))
  if (diff === 0) return "Aujourd'hui"
  if (diff === 1) return 'Hier'
  return `Il y a ${diff} jours`
}

export default function PipelineTabs({ linkedInLeads }: Props) {
  return (
    <div className="rounded-xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] overflow-hidden">
      {/* Header */}
      <div className="px-6 py-3 border-b border-[var(--border-color)] flex items-center gap-3">
        <span className="text-sm font-medium text-[var(--text-primary)]">LinkedIn Jobs</span>
        <span className="inline-flex items-center justify-center rounded-full bg-[var(--border-color)] px-1.5 min-w-[20px] h-[20px] text-[10px] font-bold text-[var(--text-content)]">
          {linkedInLeads.length}
        </span>
      </div>

      {linkedInLeads.length === 0 ? (
        <div className="px-6 py-16 text-center text-[var(--text-tertiary)]">
          <p className="text-sm">Aucun poste LinkedIn collecté.</p>
          <p className="text-xs mt-1">
            Lance le pipeline pour récupérer les offres d&apos;emploi commerciales.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[var(--bg-card-header)] border-b border-[var(--border-color)] text-xs text-[var(--text-tertiary)] uppercase tracking-wider">
                <th className="px-4 py-3 text-left font-medium">Entreprise</th>
                <th className="px-4 py-3 text-left font-medium">Poste recherché</th>
                <th className="px-4 py-3 text-left font-medium">Localisation</th>
                <th className="px-4 py-3 text-left font-medium">Posté</th>
                <th className="px-4 py-3 text-center font-medium">ICP</th>
                <th className="px-4 py-3 text-left font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]/50">
              {linkedInLeads.map((lead) => (
                <tr
                  key={lead.id}
                  className="hover:bg-[var(--bg-card-hover)] transition-colors align-top"
                >
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-1.5">
                      <p className="font-medium text-[var(--text-primary)]">{lead.company_name}</p>
                      {lead.isNew && (
                        <span className="inline-flex items-center rounded-full bg-[var(--violet-bg)] border border-[var(--violet-border)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--violet-text)] uppercase tracking-wide">
                          NEW
                        </span>
                      )}
                    </div>
                    {lead.domain && (
                      <p className="text-xs text-[var(--text-tertiary)] mt-0.5">{lead.domain}</p>
                    )}
                    {lead.saved_to_crm && (
                      <span className="inline-flex items-center rounded-full bg-[var(--emerald-bg)] border border-[var(--emerald-border)]/50 px-1.5 py-0.5 text-[10px] font-medium text-[var(--emerald-text)] mt-1">
                        ✓ CRM
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="inline-flex items-center rounded-full border border-[var(--blue-border)] bg-[var(--blue-bg)] px-2 py-0.5 text-xs font-medium text-[var(--blue-text)]">
                      {lead.job_title}
                    </span>
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="text-xs text-[var(--text-secondary)]">{lead.country ?? '—'}</p>
                    {lead.job_location && (
                      <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5">
                        {lead.job_location}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <p className="text-xs text-[var(--text-secondary)]">
                      {daysSince(lead.created_at)}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-center">
                    {lead.icp_score !== null ? (
                      <span
                        className={`text-sm font-bold ${lead.icp_score >= 70 ? 'text-[var(--emerald-text)]' : lead.icp_score >= 40 ? 'text-[var(--amber-text)]' : 'text-[var(--text-tertiary)]'}`}
                      >
                        {lead.icp_score}
                      </span>
                    ) : (
                      <span className="text-[var(--text-tertiary)] text-xs">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <LeadActions
                      leadId={lead.id}
                      companyName={lead.company_name}
                      industry={null}
                      aiSummary={lead.ai_summary}
                      signals={lead.signals}
                      savedToCrm={lead.saved_to_crm}
                      contactCount={lead.contact_count}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
