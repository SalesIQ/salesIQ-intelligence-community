import Link from 'next/link'
import { getTranslations } from 'next-intl/server'

export default async function NotFound() {
  const t = await getTranslations('errors')

  return (
    <div className="min-h-screen bg-[var(--bg-page)] flex items-center justify-center p-8">
      <div className="max-w-md w-full text-center space-y-4">
        <p className="text-xs font-semibold text-[var(--indigo-text)] uppercase tracking-widest">
          {t('notFound')}
        </p>
        <h2 className="text-4xl font-bold text-[var(--text-primary)]">404</h2>
        <p className="text-sm text-[var(--text-secondary)]">{t('notFoundMessage')}</p>
        <Link
          href="/"
          className="inline-block rounded-lg bg-[var(--btn-secondary-bg)] px-5 py-2 text-sm font-medium text-white hover:bg-[var(--btn-secondary-bg-hover)] transition"
        >
          {t('backToDashboard')}
        </Link>
      </div>
    </div>
  )
}
