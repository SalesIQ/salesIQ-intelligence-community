'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'

interface Props {
  buyerName: string
  buyerCountry: string
  buyerRegion: string | null
  contactEmail: string | null
  contactPhone: string | null
  existingGlobalCompanyId: string | null
  existingLeadId: string | null
}

export default function TenderBuyerActions({
  buyerName,
  buyerCountry,
  buyerRegion,
  contactEmail,
  contactPhone,
  existingGlobalCompanyId,
  existingLeadId,
}: Props) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)

  async function handleAddToPipeline() {
    if (loading) return
    setLoading(true)
    try {
      if (existingGlobalCompanyId) {
        const res = await fetch(
          `/api/global-companies/${existingGlobalCompanyId}/add-to-pipeline`,
          {
            method: 'POST',
          },
        )
        const data = await res.json()
        if (!res.ok || !data.success) {
          toast.error(data.error || "Erreur lors de l'ajout")
          return
        }
        toast.success('Ajouté au pipeline')
        router.push(`/crm/companies/${data.leadId}`)
      } else {
        const res = await fetch('/api/crm/companies', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            company_name: buyerName,
            country: buyerCountry,
            region: buyerRegion,
            email: contactEmail,
            phone: contactPhone,
            source: 'TENDER_IMPORT',
          }),
        })
        const data = await res.json()
        if (!res.ok || !data.success) {
          toast.error(data.error || 'Erreur lors de la création')
          return
        }
        toast.success('Entreprise ajoutée au pipeline')
        router.push(`/crm/companies/${data.lead.id}`)
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setLoading(false)
    }
  }

  if (existingLeadId) {
    return (
      <button
        onClick={() => router.push(`/crm/companies/${existingLeadId}`)}
        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--indigo-border)] bg-[var(--indigo-bg)] px-3 py-1.5 text-[11px] font-medium text-[var(--indigo-text)] hover:opacity-80 transition"
      >
        Voir dans le CRM →
      </button>
    )
  }

  return (
    <button
      onClick={handleAddToPipeline}
      disabled={loading}
      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--emerald-border)] bg-[var(--emerald-bg)] px-3 py-1.5 text-[11px] font-medium text-[var(--emerald-text)] hover:opacity-80 transition disabled:opacity-50"
    >
      {loading ? 'Ajout…' : '+ Ajouter au CRM'}
    </button>
  )
}
