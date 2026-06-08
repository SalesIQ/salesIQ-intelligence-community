import Link from 'next/link'

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <header className="border-b border-[var(--border-color)]">
        <div className="mx-auto max-w-3xl px-6 py-4 flex items-center justify-between">
          <Link href="/" className="text-sm font-semibold">
            SalesIQ
          </Link>
          <nav className="flex items-center gap-4 text-xs text-[var(--text-tertiary)]">
            <Link href="/privacy" className="hover:text-[var(--text-primary)]">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-[var(--text-primary)]">
              Terms
            </Link>
            <Link href="/dpa" className="hover:text-[var(--text-primary)]">
              DPA
            </Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-10 prose prose-invert prose-sm">{children}</main>
      <footer className="border-t border-[var(--border-color)] mt-16">
        <div className="mx-auto max-w-3xl px-6 py-6 text-[10px] text-[var(--text-tertiary)] text-center">
          © {new Date().getFullYear()} SalesIQ · AGPL-3.0-or-later · This is template content —
          replace with content reviewed by counsel before production use.
        </div>
      </footer>
    </div>
  )
}
