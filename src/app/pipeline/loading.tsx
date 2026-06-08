export default function PipelineLoading() {
  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <div className="border-b border-[var(--border-color)] px-8 py-5">
        <div className="max-w-6xl mx-auto">
          <div className="h-5 w-20 rounded bg-[var(--bg-card-hover)] animate-pulse" />
          <div className="h-3 w-40 rounded bg-[var(--bg-card-hover)] animate-pulse mt-2" />
        </div>
      </div>
      <div className="px-8 py-6">
        <div className="flex gap-4 overflow-hidden">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="w-72 shrink-0">
              <div className="h-8 rounded-lg bg-[var(--bg-card-hover)] animate-pulse mb-3" />
              {[...Array(3 - (i % 2))].map((_, j) => (
                <div
                  key={j}
                  className="h-24 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] animate-pulse mb-2"
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </main>
  )
}
