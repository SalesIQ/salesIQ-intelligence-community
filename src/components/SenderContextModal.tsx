'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'

export interface SenderContext {
  type: 'company' | 'product'
  productId?: string
}

interface Profile {
  company_name: string | null
  description: string | null
  value_prop: string | null
}

interface Product {
  id: string
  type: string
  name: string
  target_audience: string | null
}

interface Props {
  isOpen: boolean
  onClose: () => void
  onConfirm: (context: SenderContext) => void
}

function ProductOption({
  product,
  selected,
  onSelect,
}: {
  product: Product
  selected: SenderContext
  onSelect: (s: SenderContext) => void
}) {
  const isSelected = selected.type === 'product' && selected.productId === product.id
  const icon = product.type === 'service' ? '🎯' : '📦'
  return (
    <button
      onClick={() => onSelect({ type: 'product', productId: product.id })}
      className={`w-full rounded-lg border p-3.5 text-left transition ${isSelected ? 'border-[var(--violet-border)] bg-violet-900/20' : 'border-[var(--border-color)] hover:border-[var(--border-color)]'}`}
    >
      <div className="flex items-center gap-3">
        <div
          className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center ${isSelected ? 'border-violet-500' : 'border-[var(--border-color)]'}`}
        >
          {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-violet-500" />}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-[var(--text-primary)]">
            {icon} {product.name}
          </p>
          {product.target_audience && (
            <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5 truncate">
              {product.target_audience}
            </p>
          )}
        </div>
      </div>
    </button>
  )
}

export default function SenderContextModal({ isOpen, onClose, onConfirm }: Props) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [selected, setSelected] = useState<SenderContext>({ type: 'company' })
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!isOpen) return
    setLoading(true)
    Promise.all([
      fetch('/api/sender-profile').then((r) => r.json()),
      fetch('/api/settings/products').then((r) => r.json()),
    ])
      .then(([profileData, productsData]) => {
        setProfile(profileData.profile)
        setProducts(productsData.products || [])
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [isOpen])

  if (!isOpen) return null

  const hasProfile = profile?.description || profile?.company_name

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center">
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl shadow-2xl shadow-black/30 animate-scale-in w-full max-w-md mx-4">
        <div className="p-6 border-b border-[var(--border-color)]">
          <h2 className="text-base font-semibold tracking-tight font-[family-name:var(--font-outfit)] text-[var(--text-primary)]">
            Générer en tant que...
          </h2>
          <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5">
            Choisissez le contexte pour personnaliser le message
          </p>
        </div>

        <div className="p-6 space-y-2">
          {loading ? (
            <p className="text-xs text-[var(--text-tertiary)] text-center py-4">Chargement...</p>
          ) : (
            <>
              {/* Company option */}
              <button
                onClick={() => setSelected({ type: 'company' })}
                className={`w-full rounded-lg border p-3.5 text-left transition ${selected.type === 'company' ? 'border-[var(--indigo-border)] bg-[var(--indigo-bg)]' : 'border-[var(--border-color)] hover:border-[var(--border-color)]'}`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center ${selected.type === 'company' ? 'border-indigo-500' : 'border-[var(--border-color)]'}`}
                  >
                    {selected.type === 'company' && (
                      <div className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-[var(--text-primary)]">
                      {profile?.company_name || 'Mon entreprise'}
                    </p>
                    {profile?.value_prop ? (
                      <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5 truncate">
                        {profile.value_prop}
                      </p>
                    ) : !hasProfile ? (
                      <p className="text-[10px] text-[var(--orange-text)] mt-0.5">
                        Profil non configuré —{' '}
                        <Link href="/settings/sender-profile" className="underline">
                          Configurer
                        </Link>
                      </p>
                    ) : null}
                  </div>
                </div>
              </button>

              {/* Products */}
              {products.filter((p) => p.type === 'product').length > 0 && (
                <div className="space-y-1.5 pt-2">
                  <p className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider px-1">
                    Produits
                  </p>
                  {products
                    .filter((p) => p.type === 'product')
                    .map((p) => (
                      <ProductOption
                        key={p.id}
                        product={p}
                        selected={selected}
                        onSelect={setSelected}
                      />
                    ))}
                </div>
              )}

              {/* Services */}
              {products.filter((p) => p.type === 'service').length > 0 && (
                <div className="space-y-1.5 pt-2">
                  <p className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider px-1">
                    Services
                  </p>
                  {products
                    .filter((p) => p.type === 'service')
                    .map((p) => (
                      <ProductOption
                        key={p.id}
                        product={p}
                        selected={selected}
                        onSelect={setSelected}
                      />
                    ))}
                </div>
              )}

              {products.length === 0 && (
                <p className="text-center text-[10px] text-[var(--text-tertiary)] py-2">
                  <Link
                    href="/settings/sender-profile"
                    className="text-[var(--accent-text)] hover:text-[var(--accent-text)]"
                  >
                    + Ajouter des produits
                  </Link>{' '}
                  pour des messages ultra-ciblés
                </p>
              )}
            </>
          )}
        </div>

        <div className="flex gap-3 p-6 border-t border-[var(--border-color)]">
          <button
            onClick={onClose}
            className="flex-1 rounded-xl border border-[var(--border-color)] py-2 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
          >
            Annuler
          </button>
          <button
            onClick={() => onConfirm(selected)}
            className="flex-1 rounded-xl bg-[var(--btn-secondary-bg)] py-2 text-sm text-white font-medium hover:bg-[var(--btn-secondary-bg-hover)] transition"
          >
            Générer →
          </button>
        </div>
      </div>
    </div>
  )
}
