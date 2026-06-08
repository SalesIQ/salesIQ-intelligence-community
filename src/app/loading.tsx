export default function DashboardLoading() {
  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <div className="border-b border-[var(--border-color)] px-8 py-5">
        <div className="max-w-6xl mx-auto">
          <div className="h-5 w-24 rounded bg-[var(--bg-card-hover)] animate-pulse" />
          <div className="h-3 w-48 rounded bg-[var(--bg-card-hover)] animate-pulse mt-2" />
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
              <div className="h-3 w-16 rounded bg-[var(--bg-card-hover)] animate-pulse" />
              <div className="h-7 w-12 rounded bg-[var(--bg-card-hover)] animate-pulse mt-2" />
            </div>
          ))}
        </div>
        {/* Panel skeletons */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {[...Array(2)].map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5"
            >
              <div className="h-4 w-32 rounded bg-[var(--bg-card-hover)] animate-pulse mb-4" />
              {[...Array(3)].map((_, j) => (
                <div
                  key={j}
                  className="h-10 rounded-lg bg-[var(--bg-card-hover)] animate-pulse mb-2"
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </main>
  )
}
