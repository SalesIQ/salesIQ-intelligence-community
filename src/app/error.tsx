'use client'

import { useEffect } from 'react'
import { useTranslations } from 'next-intl'

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const t = useTranslations('errors')

  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <div className="min-h-screen bg-[var(--bg-page)] flex items-center justify-center p-8">
      <div className="max-w-md w-full rounded-xl border border-red-900 bg-[var(--red-bg)] p-8 text-center space-y-4">
        <p className="text-xs font-semibold text-[var(--red-text)] uppercase tracking-widest">
          {t('label')}
        </p>
        <h2 className="text-lg font-bold text-[var(--text-primary)]">{t('generic')}</h2>
        <p className="text-sm text-[var(--text-secondary)]">{error.message || t('unexpected')}</p>
        <button
          onClick={reset}
          className="rounded-lg bg-[var(--btn-secondary-bg)] px-5 py-2 text-sm font-medium text-white hover:bg-[var(--btn-secondary-bg-hover)] transition"
        >
          {t('tryAgain')}
        </button>
      </div>
    </div>
  )
}
