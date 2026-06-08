'use client'

interface Props {
  title: string
  subtitle?: string
  backHref?: string
  backLabel?: string
  children?: React.ReactNode // right-side actions (buttons)
}

export default function PageHeader({ title, subtitle, backHref, backLabel, children }: Props) {
  return (
    <div className="border-b border-[var(--border-color)] px-8 py-6">
      <div className="max-w-6xl mx-auto">
        {backHref && (
          <a
            href={backHref}
            className="text-xs text-[var(--text-tertiary)] hover:text-[var(--accent-text)] transition-colors inline-flex items-center gap-1.5 mb-2 group"
          >
            <span className="transition-transform group-hover:-translate-x-0.5">←</span>
            {backLabel || 'Retour'}
          </a>
        )}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-[var(--text-primary)] tracking-tight font-[family-name:var(--font-outfit)]">
              {title}
            </h1>
            {subtitle && <p className="text-sm text-[var(--text-tertiary)] mt-1">{subtitle}</p>}
          </div>
          {children && <div className="flex items-center gap-3">{children}</div>}
        </div>
      </div>
    </div>
  )
}
