'use client'

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  PieChart,
  Pie,
  Legend,
  LineChart,
  Line,
  CartesianGrid,
} from 'recharts'

export interface MarketMapData {
  bySector: { industry: string; count: number; avgScore: number }[]
  byCountry: { country: string; count: number }[]
  bySignalType: {
    type: string
    count: number
    topLeads: { company_name: string; icp_score: number | null }[]
  }[]
  timeline: { date: string; discovered: number; contacted: number }[]
}

const PIE_COLORS = ['#6366f1', '#34d399', '#f59e0b', '#a78bfa', '#60a5fa', '#f472b6', '#94a3b8']

const SIGNAL_META: Record<string, { label: string; color: string; border: string; text: string }> =
  {
    HIRING: {
      label: 'Recrutement',
      color: 'bg-[var(--blue-bg)]',
      border: 'border-[var(--blue-border)]',
      text: 'text-[var(--blue-text)]',
    },
    FUNDRAISING: {
      label: 'Levée de fonds',
      color: 'bg-[var(--emerald-bg)]',
      border: 'border-[var(--emerald-border)]',
      text: 'text-[var(--emerald-text)]',
    },
    EXPANSION: {
      label: 'Expansion',
      color: 'bg-[var(--purple-bg)]',
      border: 'border-purple-800',
      text: 'text-[var(--purple-text)]',
    },
    NEWS: {
      label: 'News',
      color: 'bg-[var(--bg-input)]',
      border: 'border-[var(--border-color)]',
      text: 'text-[var(--text-secondary)]',
    },
  }

function barColor(avgScore: number) {
  if (avgScore >= 70) return '#34d399'
  if (avgScore >= 40) return '#f59e0b'
  return '#6b7280'
}

const tooltipStyle = {
  backgroundColor: '#111827',
  border: '1px solid #374151',
  borderRadius: '8px',
  color: '#f9fafb',
  fontSize: '12px',
}

export default function MarketMapCharts({ data }: { data: MarketMapData }) {
  const { bySector, byCountry, bySignalType, timeline } = data
  const total = byCountry.reduce((s, c) => s + c.count, 0)

  return (
    <div className="space-y-6">
      {/* Sector + Country side by side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Bar chart — sectors */}
        <div className="rounded-xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] p-6">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">
            Répartition par secteur
          </h3>
          <p className="text-xs text-[var(--text-tertiary)] mb-4">
            Coloré selon le score ICP moyen
          </p>
          {bySector.length === 0 ? (
            <p className="text-xs text-[var(--text-tertiary)] py-8 text-center">Aucune donnée</p>
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(200, bySector.length * 36)}>
              <BarChart
                data={bySector}
                layout="vertical"
                margin={{ left: 8, right: 24, top: 4, bottom: 4 }}
              >
                <XAxis
                  type="number"
                  tick={{ fill: '#6b7280', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="industry"
                  width={160}
                  tick={{ fill: '#9ca3af', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value, _name, props) => [
                    `${value} leads · score moy. ${props.payload.avgScore}`,
                    '',
                  ]}
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                />
                {}
                <Bar
                  dataKey="count"
                  radius={[0, 4, 4, 0]}
                  onClick={(d: any) => {
                    window.location.href = `/?industry=${encodeURIComponent(d.industry)}`
                  }}
                  style={{ cursor: 'pointer' }}
                >
                  {bySector.map((entry, i) => (
                    <Cell key={i} fill={barColor(entry.avgScore)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Pie chart — countries */}
        <div className="rounded-xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] p-6">
          <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">
            Distribution géographique
          </h3>
          <p className="text-xs text-[var(--text-tertiary)] mb-4">Répartition des leads par pays</p>
          {byCountry.length === 0 ? (
            <p className="text-xs text-[var(--text-tertiary)] py-8 text-center">Aucune donnée</p>
          ) : (
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <ResponsiveContainer width={200} height={200}>
                <PieChart>
                  <Pie
                    data={byCountry}
                    dataKey="count"
                    nameKey="country"
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={90}
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    onClick={(d: any) => {
                      if (d.country && d.country !== 'Autres')
                        window.location.href = `/?country=${encodeURIComponent(d.country)}`
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    {byCountry.map((_, i) => (
                      <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v} leads`, '']} />
                </PieChart>
              </ResponsiveContainer>
              <div className="flex flex-col gap-1.5 min-w-0">
                {byCountry.map((c, i) => (
                  <div key={c.country} className="flex items-center gap-2 text-xs">
                    <span
                      className="inline-block h-2.5 w-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }}
                    />
                    <span className="text-[var(--text-content)] truncate">{c.country}</span>
                    <span className="text-[var(--text-tertiary)] ml-auto pl-2">
                      {c.count} · {Math.round((c.count / total) * 100)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Signal cards */}
      <div>
        <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">Carte des signaux</h3>
        <p className="text-xs text-[var(--text-tertiary)] mb-4">
          Signaux détectés par type avec top entreprises
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {(['HIRING', 'FUNDRAISING', 'EXPANSION', 'NEWS'] as const).map((type) => {
            const meta = SIGNAL_META[type]
            const entry = bySignalType.find((s) => s.type === type)
            return (
              <div
                key={type}
                className={`rounded-xl border ${meta.border} ${meta.color} p-4 space-y-3`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-semibold uppercase tracking-wider ${meta.text}`}>
                    {meta.label}
                  </span>
                  <span className={`text-lg font-bold ${meta.text}`}>{entry?.count ?? 0}</span>
                </div>
                <div className="space-y-1">
                  {entry?.topLeads.length ? (
                    entry.topLeads.map((l, i) => (
                      <div key={i} className="flex items-center justify-between gap-2">
                        <span className="text-xs text-[var(--text-content)] truncate">
                          {l.company_name}
                        </span>
                        {l.icp_score !== null && (
                          <span className="text-xs text-[var(--text-tertiary)] shrink-0">
                            {l.icp_score}
                          </span>
                        )}
                      </div>
                    ))
                  ) : (
                    <p className="text-xs text-[var(--text-tertiary)]">Aucun signal</p>
                  )}
                </div>
                <a
                  href={`/?signal=${type}`}
                  className={`block text-center text-xs ${meta.text} hover:opacity-80 transition border ${meta.border} rounded-lg py-1`}
                >
                  Voir tous →
                </a>
              </div>
            )
          })}
        </div>
      </div>

      {/* Timeline */}
      <div className="rounded-xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] p-6">
        <h3 className="text-sm font-semibold text-[var(--text-primary)] mb-1">
          Timeline des découvertes
        </h3>
        <p className="text-xs text-[var(--text-tertiary)] mb-4">Activité des 30 derniers jours</p>
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={timeline} margin={{ left: 0, right: 16, top: 4, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" vertical={false} />
            <XAxis
              dataKey="date"
              tick={{ fill: '#6b7280', fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              interval={6}
            />
            <YAxis
              tick={{ fill: '#6b7280', fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
              width={24}
            />
            <Tooltip contentStyle={tooltipStyle} />
            <Line
              type="monotone"
              dataKey="discovered"
              name="Découverts"
              stroke="#6366f1"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
            />
            <Line
              type="monotone"
              dataKey="contacted"
              name="Contactés"
              stroke="#34d399"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4 }}
            />
            <Legend wrapperStyle={{ fontSize: '12px', color: '#9ca3af', paddingTop: '12px' }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
