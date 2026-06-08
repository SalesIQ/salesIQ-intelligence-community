'use client'

import { useState } from 'react'
import LinkedInCompanySearch from '@/components/LinkedInCompanySearch'
import GoogleMapsSearch from '@/components/GoogleMapsSearch'
import LinkedInJobsSearch from '@/components/LinkedInJobsSearch'
import LinkedInPeopleSearch from '@/components/LinkedInPeopleSearch'

export default function LinkedInSearchTabs() {
  const [activeTab, setActiveTab] = useState<'companies' | 'people' | 'maps' | 'jobs'>('companies')

  return (
    <div className="space-y-6">
      {/* Tab toggle */}
      <div className="flex gap-0.5 border-b border-[var(--border-color)]">
        <button
          onClick={() => setActiveTab('companies')}
          className={`px-4 py-2 text-sm border-b-2 transition ${
            activeTab === 'companies'
              ? 'border-indigo-500 text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-content)]'
          }`}
        >
          Recherche par Nom/Secteur
        </button>
        <button
          onClick={() => setActiveTab('people')}
          className={`px-4 py-2 text-sm border-b-2 transition ${
            activeTab === 'people'
              ? 'border-indigo-500 text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-content)]'
          }`}
        >
          Recherche de contacts
        </button>
        <button
          onClick={() => setActiveTab('jobs')}
          className={`px-4 py-2 text-sm border-b-2 transition ${
            activeTab === 'jobs'
              ? 'border-indigo-500 text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-content)]'
          }`}
        >
          Entreprises qui recrutent
        </button>
        <button
          onClick={() => setActiveTab('maps')}
          className={`px-4 py-2 text-sm border-b-2 transition ${
            activeTab === 'maps'
              ? 'border-indigo-500 text-[var(--text-primary)]'
              : 'border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-content)]'
          }`}
        >
          Google Maps
        </button>
      </div>

      {/* Tab content */}
      {activeTab === 'companies' && <LinkedInCompanySearch />}
      {activeTab === 'people' && <LinkedInPeopleSearch />}
      {activeTab === 'maps' && <GoogleMapsSearch />}
      {activeTab === 'jobs' && <LinkedInJobsSearch />}
    </div>
  )
}
