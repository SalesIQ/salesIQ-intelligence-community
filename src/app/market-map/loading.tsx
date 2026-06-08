export default function MarketMapLoading() {
  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <div className="border-b border-[var(--border-color)] px-8 py-5">
        <div className="max-w-6xl mx-auto">
          <div className="h-5 w-28 rounded bg-[var(--bg-card-hover)] animate-pulse" />
          <div className="h-3 w-44 rounded bg-[var(--bg-card-hover)] animate-pulse mt-2" />
        </div>
      </div>
      <div className="max-w-6xl mx-auto px-8 py-6 space-y-6">
        {/* KPI skeletons */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[...Array(4)].map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5"
            >
              <div className="h-3 w-20 rounded bg-[var(--bg-card-hover)] animate-pulse" />
              <div className="h-8 w-14 rounded bg-[var(--bg-card-hover)] animate-pulse mt-2" />
              <div className="h-3 w-24 rounded bg-[var(--bg-card-hover)] animate-pulse mt-2" />
            </div>
          ))}
        </div>
        {/* Chart skeletons */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {[...Array(4)].map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5"
            >
              <div className="h-4 w-36 rounded bg-[var(--bg-card-hover)] animate-pulse mb-4" />
              <div className="h-48 rounded-lg bg-[var(--bg-card-hover)] animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    </main>
  )
}
