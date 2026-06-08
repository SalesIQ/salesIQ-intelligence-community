'use client'

import { useState } from 'react'
import PageHeader from '@/components/ui/PageHeader'
import DiscoverySearch from '@/components/DiscoverySearch'
import FeedTab from './FeedTab'
import TenderRulesTab from './TenderRulesTab'
import TendersTab from './TendersTab'
import type { DetectedSignalItem, SignalRuleItem, SignalRuleTemplate } from './types'

interface Props {
  initialSignals: DetectedSignalItem[]
  initialRules: SignalRuleItem[]
  templates: SignalRuleTemplate[]
  counts: {
    newSignals: number
    activeRules: number
    openTenders: number
  }
}

type MainTab = 'search' | 'tenders'
type TendersSubTab = 'feed' | 'rules' | 'list'

export default function SignalsClient({ initialSignals, initialRules, counts }: Props) {
  const [mainTab, setMainTab] = useState<MainTab>('search')
  const [tendersSubTab, setTendersSubTab] = useState<TendersSubTab>('feed')

  // Only tender rules are exposed in the UI now (the News tab has been removed).
  const tenderRules = initialRules.filter((r) => r.sourceType === 'TENDER_API')
  const tenderSignals = initialSignals.filter((s) => s.signalType === 'PUBLIC_TENDER')

  const subtitles: Record<MainTab, string> = {
    search: "Claude recherche sur le web des entreprises avec des signaux d'achat",
    tenders: 'Marches publics en Suisse et en France',
  }

  return (
    <div className="min-h-screen bg-[var(--bg-page)]">
      <PageHeader title="Recherche par signaux" subtitle={subtitles[mainTab]} />

      {/* Main tabs */}
      <div className="border-b border-[var(--border-color)] px-8">
        <div className="max-w-6xl mx-auto flex items-center gap-1">
          <MainTabButton
            label="Recherche IA"
            isActive={mainTab === 'search'}
            onClick={() => setMainTab('search')}
          />
          <MainTabButton
            label="Appels d'offres"
            count={counts.openTenders}
            isActive={mainTab === 'tenders'}
            onClick={() => setMainTab('tenders')}
          />
        </div>
      </div>

      {/* Sub tabs (only for tenders) */}
      {mainTab === 'tenders' && (
        <div className="border-b border-[var(--border-color)] px-8">
          <div className="max-w-6xl mx-auto flex items-center gap-4">
            <SubTabButton
              label="Feed"
              isActive={tendersSubTab === 'feed'}
              onClick={() => setTendersSubTab('feed')}
            />
            <SubTabButton
              label="Regles"
              count={tenderRules.filter((r) => r.isActive).length}
              isActive={tendersSubTab === 'rules'}
              onClick={() => setTendersSubTab('rules')}
            />
            <SubTabButton
              label="Liste Appels d'offres"
              isActive={tendersSubTab === 'list'}
              onClick={() => setTendersSubTab('list')}
            />
          </div>
        </div>
      )}

      {/* Content */}
      <div className="px-8 py-8">
        <div className="max-w-6xl mx-auto">
          {/* Recherche IA */}
          {mainTab === 'search' && (
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6 backdrop-blur-sm">
              <DiscoverySearch previousSearches={[]} />
            </div>
          )}

          {/* Appels d'offres */}
          {mainTab === 'tenders' && tendersSubTab === 'feed' && (
            <FeedTab initialSignals={tenderSignals} onlyType="PUBLIC_TENDER" />
          )}
          {mainTab === 'tenders' && tendersSubTab === 'rules' && (
            <TenderRulesTab initialRules={tenderRules} />
          )}
          {mainTab === 'tenders' && tendersSubTab === 'list' && <TendersTab />}
        </div>
      </div>
    </div>
  )
}

function MainTabButton({
  label,
  count,
  isActive,
  onClick,
}: {
  label: string
  count?: number
  isActive: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={`relative px-4 py-3 text-sm font-medium transition-colors ${
        isActive
          ? 'text-[var(--text-primary)]'
          : 'text-[var(--text-tertiary)] hover:text-[var(--text-content)]'
      }`}
    >
      <span className="flex items-center gap-2">
        {label}
        {count !== undefined && count > 0 && (
          <span
            className={`inline-flex items-center justify-center rounded-full px-1.5 min-w-[18px] h-[18px] text-[10px] font-bold leading-none ${
              isActive
                ? 'bg-gradient-to-r from-violet-500 to-indigo-500 text-white'
                : 'bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-secondary)]'
            }`}
          >
            {count}
          </span>
        )}
      </span>
      {isActive && (
        <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-violet-500 to-indigo-500" />
      )}
    </button>
  )
}

function SubTabButton({
  label,
  count,
  isActive,
  onClick,
}: {
  label: string
  count?: number
  isActive: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={`relative px-1 py-2.5 text-xs font-medium transition-colors ${
        isActive
          ? 'text-[var(--text-primary)]'
          : 'text-[var(--text-tertiary)] hover:text-[var(--text-content)]'
      }`}
    >
      {label}
      {count !== undefined && count > 0 && (
        <span
          className={`ml-1.5 inline-flex items-center justify-center rounded-full px-1.5 min-w-[16px] h-[16px] text-[9px] font-bold leading-none ${
            isActive
              ? 'bg-gradient-to-r from-violet-500 to-indigo-500 text-white'
              : 'bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-secondary)]'
          }`}
        >
          {count}
        </span>
      )}
      {isActive && (
        <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-violet-500 to-indigo-500" />
      )}
    </button>
  )
}
