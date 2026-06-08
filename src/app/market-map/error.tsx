'use client'

export default function MarketMapError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] flex items-center justify-center">
      <div className="text-center space-y-4">
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 inline-block">
          <svg
            className="w-10 h-10 text-[var(--text-tertiary)]"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"
            />
          </svg>
        </div>
        <h2 className="text-sm font-medium text-[var(--text-content)]">
          Erreur lors du chargement du Market Map
        </h2>
        <p className="text-xs text-[var(--text-tertiary)] max-w-xs">
          Une erreur est survenue. Cela peut être dû à un problème de connexion à la base de
          données.
        </p>
        <button
          onClick={reset}
          className="rounded-xl bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] transition"
        >
          Réessayer
        </button>
      </div>
    </main>
  )
}
