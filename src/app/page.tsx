import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import Link from 'next/link'
import EmptyState from '@/components/ui/EmptyState'

export const dynamic = 'force-dynamic'

export default async function Dashboard() {
  const { userId, workspaceId } = await requireUser()
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())

  const [
    totalCompanies,
    totalContacts,
    activeDeals,
    totalDealAmount,
    activeCadences,
    scheduledExecutions,
    sentToday,
    repliedTotal,
    recentMessages,
    upcomingActions,
    // Onboarding checks
    profile,
    emailConnection,
    linkedinConnection,
    totalLeads,
  ] = await Promise.all([
    prisma.lead.count({ where: { crm_status: { not: null }, workspace_id: workspaceId } }),
    prisma.contact.count({ where: { workspace_id: workspaceId } }),
    prisma.deal.count({ where: { workspace_id: workspaceId } }),
    prisma.deal.aggregate({ where: { workspace_id: workspaceId }, _sum: { amount: true } }),
    prisma.cadence.count({ where: { status: 'active', workspace_id: workspaceId } }),
    prisma.cadenceExecution.count({
      where: { status: 'scheduled', cadence: { workspace_id: workspaceId } },
    }),
    prisma.cadenceExecution.count({
      where: {
        status: 'sent',
        sent_at: { gte: todayStart },
        cadence: { workspace_id: workspaceId },
      },
    }),
    prisma.cadenceExecution.count({
      where: { status: 'replied', cadence: { workspace_id: workspaceId } },
    }),
    prisma.message.findMany({
      where: { workspace_id: workspaceId, user_id: userId },
      orderBy: { created_at: 'desc' },
      take: 5,
      include: {
        contact: { select: { full_name: true } },
        lead: { select: { company_name: true } },
      },
    }),
    prisma.deal.findMany({
      where: { next_action: { not: null }, workspace_id: workspaceId },
      orderBy: { next_action_date: 'asc' },
      take: 5,
      select: {
        id: true,
        name: true,
        next_action: true,
        next_action_date: true,
        blocking_status: true,
        lead: { select: { company_name: true } },
      },
    }),
    // Onboarding
    prisma.workspaceProfile.findUnique({
      where: { workspace_id: workspaceId },
      select: { company_name: true, value_prop: true },
    }),
    prisma.oAuthConnection.findFirst({
      where: {
        user_id: userId,
        provider: { in: ['microsoft', 'outlook_unipile'] },
        is_active: true,
      },
      select: { id: true },
    }),
    prisma.oAuthConnection.findFirst({
      where: { user_id: userId, provider: 'linkedin_unipile', is_active: true },
      select: { id: true },
    }),
    prisma.lead.count({ where: { workspace_id: workspaceId } }),
  ])

  const pipelineValue = totalDealAmount._sum.amount || 0

  function timeAgo(date: Date) {
    const mins = Math.floor((now.getTime() - date.getTime()) / 60000)
    if (mins < 60) return `il y a ${mins}m`
    const hours = Math.floor(mins / 60)
    if (hours < 24) return `il y a ${hours}h`
    const days = Math.floor(hours / 24)
    return `il y a ${days}j`
  }

  const hasProfile = !!(profile?.company_name && profile?.value_prop)
  const hasEmail = !!emailConnection
  const hasLinkedIn = !!linkedinConnection
  const hasLeads = totalLeads > 0
  const onboardingComplete = hasProfile && hasEmail && hasLinkedIn && hasLeads
  const onboardingSteps = [
    {
      done: hasProfile,
      label: 'Configurer votre profil entreprise',
      href: '/settings/sender-profile',
    },
    { done: hasEmail, label: 'Connecter votre email (Outlook)', href: '/settings/connections' },
    { done: hasLinkedIn, label: 'Connecter LinkedIn', href: '/settings/connections' },
    { done: hasLeads, label: 'Decouvrir votre premier lead', href: '/discovery' },
  ]

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] bg-glow">
      {/* Onboarding banner */}
      {!onboardingComplete && (
        <div className="border-b border-[var(--border-color)] bg-[var(--bg-card)] px-8 py-5 animate-fade-in-down">
          <div className="max-w-6xl mx-auto">
            <p className="text-sm font-semibold text-[var(--text-primary)] mb-4 font-[family-name:var(--font-outfit)]">
              Bienvenue — Configurez votre espace
            </p>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {onboardingSteps.map((step, i) => (
                <Link
                  key={step.label}
                  href={step.href}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-xs transition-all duration-200 animate-fade-in-up stagger-${i + 1} ${
                    step.done
                      ? 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]'
                      : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[var(--violet-border)] hover:text-[var(--violet-text)] hover:bg-[var(--violet-bg)]'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full border-2 flex items-center justify-center text-[10px] shrink-0 transition-all ${
                      step.done
                        ? 'border-[var(--emerald-text)] bg-[var(--emerald-text)] text-white'
                        : 'border-[var(--border-color)]'
                    }`}
                  >
                    {step.done ? '✓' : ''}
                  </span>
                  {step.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="border-b border-[var(--border-color)] px-8 py-7">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-2xl font-bold text-[var(--text-primary)] tracking-tight font-[family-name:var(--font-outfit)]">
            Bonjour
          </h1>
          <p className="text-sm text-[var(--text-tertiary)] mt-1.5">
            {activeCadences > 0
              ? `${activeCadences} cadence${activeCadences > 1 ? 's' : ''} active${activeCadences > 1 ? 's' : ''} · ${scheduledExecutions} envois planifies`
              : 'Aucune cadence active'}
            {sentToday > 0 && ` · ${sentToday} envoye${sentToday > 1 ? 's' : ''} aujourd'hui`}
          </p>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-8 py-8 space-y-8">
        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Entreprises"
            value={totalCompanies}
            href="/crm/companies"
            color="violet"
            index={0}
          />
          <KpiCard
            label="Contacts"
            value={totalContacts}
            href="/crm/contacts"
            color="blue"
            index={1}
          />
          <KpiCard
            label="Deals actifs"
            value={activeDeals}
            sub={pipelineValue > 0 ? `${pipelineValue.toLocaleString()} CHF` : undefined}
            href="/pipeline"
            color="emerald"
            index={2}
          />
          <KpiCard
            label="Reponses recues"
            value={repliedTotal}
            href="/follow-up"
            color="amber"
            index={3}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Prochaines actions */}
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6 backdrop-blur-sm animate-fade-in-up stagger-3">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-semibold text-[var(--text-primary)] font-[family-name:var(--font-outfit)] tracking-tight">
                Prochaines actions
              </h2>
              <Link
                href="/pipeline"
                className="text-xs text-[var(--accent-text)] hover:text-[var(--accent)] transition-colors font-medium"
              >
                Voir le pipeline →
              </Link>
            </div>
            {upcomingActions.length === 0 ? (
              <EmptyState
                icon="pipeline"
                title="Aucune action planifiee"
                description="Ajoute une prochaine etape a tes deals pour suivre ta progression"
                actionLabel="Voir le pipeline"
                actionHref="/pipeline"
              />
            ) : (
              <div className="space-y-2">
                {upcomingActions.map((deal) => {
                  const isOverdue = deal.next_action_date && new Date(deal.next_action_date) < now
                  return (
                    <Link
                      key={deal.id}
                      href="/pipeline"
                      className="flex items-center justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-3 hover:bg-[var(--bg-card-hover)] hover:border-[var(--border-color-strong)] transition-all duration-200 group"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--text-primary)] truncate group-hover:text-[var(--accent-text)] transition-colors">
                          {deal.next_action}
                        </p>
                        <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
                          {deal.lead?.company_name || deal.name}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 ml-3">
                        {deal.blocking_status === 'action_needed' && (
                          <span className="rounded-full border border-[var(--red-border)] bg-[var(--red-bg)] px-2.5 py-1 text-[10px] font-medium text-[var(--red-text)]">
                            Action requise
                          </span>
                        )}
                        {deal.blocking_status === 'awaiting_client' && (
                          <span className="rounded-full border border-[var(--yellow-border)] bg-[var(--yellow-bg)] px-2.5 py-1 text-[10px] font-medium text-[var(--yellow-text)]">
                            Attente client
                          </span>
                        )}
                        {deal.next_action_date && (
                          <span
                            className={`text-xs ${isOverdue ? 'text-[var(--red-text)] font-medium' : 'text-[var(--text-tertiary)]'}`}
                          >
                            {new Date(deal.next_action_date).toLocaleDateString('fr-CH', {
                              day: '2-digit',
                              month: '2-digit',
                            })}
                          </span>
                        )}
                      </div>
                    </Link>
                  )
                })}
              </div>
            )}
          </div>

          {/* Dernieres conversations */}
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6 backdrop-blur-sm animate-fade-in-up stagger-4">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-base font-semibold text-[var(--text-primary)] font-[family-name:var(--font-outfit)] tracking-tight">
                Dernieres conversations
              </h2>
              <Link
                href="/follow-up"
                className="text-xs text-[var(--accent-text)] hover:text-[var(--accent)] transition-colors font-medium"
              >
                Suivi actif →
              </Link>
            </div>
            {recentMessages.length === 0 ? (
              <EmptyState
                icon="messages"
                title="Aucun echange recent"
                description="Les conversations avec tes contacts apparaitront ici"
              />
            ) : (
              <div className="space-y-2">
                {recentMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className="flex items-start gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-3 hover:bg-[var(--bg-card-hover)] transition-all duration-200"
                  >
                    <span className="text-sm mt-0.5">{msg.channel === 'email' ? '📧' : '💬'}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-xs font-medium ${msg.direction === 'sent' ? 'text-[var(--violet-text)]' : 'text-[var(--emerald-text)]'}`}
                        >
                          {msg.direction === 'sent' ? 'Envoye' : 'Recu'}
                        </span>
                        <span className="text-xs text-[var(--text-tertiary)]">
                          {msg.contact?.full_name || msg.from_email || '—'}
                        </span>
                        {msg.lead && (
                          <span className="text-xs text-[var(--text-tertiary)]">
                            · {msg.lead.company_name}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-[var(--text-secondary)] truncate mt-0.5">
                        {msg.subject || msg.body.slice(0, 60)}
                      </p>
                    </div>
                    <span className="text-xs text-[var(--text-tertiary)] shrink-0">
                      {timeAgo(msg.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Quick actions */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <QuickAction
            href="/discovery"
            icon="🔍"
            label="Decouverte IA"
            desc="Trouver de nouvelles entreprises"
            index={0}
          />
          <QuickAction
            href="/cadences"
            icon="📨"
            label="Nouvelle cadence"
            desc="Lancer une sequence de prospection"
            index={1}
          />
          <QuickAction
            href="/crm/companies"
            icon="🏢"
            label="CRM Entreprises"
            desc="Gerer vos entreprises"
            index={2}
          />
          <QuickAction
            href="/agenda"
            icon="📅"
            label="Agenda"
            desc="Voir vos evenements"
            index={3}
          />
        </div>
      </div>
    </main>
  )
}

function KpiCard({
  label,
  value,
  sub,
  href,
  color,
  index,
}: {
  label: string
  value: number
  sub?: string
  href: string
  color: string
  index: number
}) {
  const colorMap: Record<string, { text: string; glow: string }> = {
    violet: { text: 'text-[var(--violet-text)]', glow: 'group-hover:shadow-violet-500/10' },
    blue: { text: 'text-[var(--blue-text)]', glow: 'group-hover:shadow-blue-500/10' },
    emerald: { text: 'text-[var(--emerald-text)]', glow: 'group-hover:shadow-emerald-500/10' },
    amber: { text: 'text-[var(--amber-text)]', glow: 'group-hover:shadow-amber-500/10' },
  }
  const c = colorMap[color] || colorMap.violet

  return (
    <Link
      href={href}
      className={`group rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6 hover:bg-[var(--bg-card-hover)] hover:border-[var(--border-color-strong)] transition-all duration-200 backdrop-blur-sm hover:shadow-xl ${c.glow} animate-fade-in-up stagger-${index + 1}`}
    >
      <p className="text-xs text-[var(--text-tertiary)] font-semibold uppercase tracking-widest font-[family-name:var(--font-outfit)]">
        {label}
      </p>
      <p
        className={`text-3xl font-bold ${c.text} mt-2 tracking-tight font-[family-name:var(--font-outfit)]`}
      >
        {value}
      </p>
      {sub && <p className="text-sm text-[var(--text-tertiary)] mt-1">{sub}</p>}
    </Link>
  )
}

function QuickAction({
  href,
  icon,
  label,
  desc,
  index,
}: {
  href: string
  icon: string
  label: string
  desc: string
  index: number
}) {
  return (
    <Link
      href={href}
      className={`group rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 hover:bg-[var(--bg-card-hover)] hover:border-[var(--border-color-strong)] transition-all duration-200 backdrop-blur-sm hover:shadow-lg animate-fade-in-up stagger-${index + 1}`}
    >
      <span className="text-xl">{icon}</span>
      <p className="text-sm font-semibold text-[var(--text-primary)] mt-3 group-hover:text-[var(--accent-text)] transition-colors font-[family-name:var(--font-outfit)]">
        {label}
      </p>
      <p className="text-xs text-[var(--text-tertiary)] mt-1 leading-relaxed">{desc}</p>
    </Link>
  )
}
