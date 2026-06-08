import Link from 'next/link'

export default function SignupLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col">
      <div className="flex-1">{children}</div>
      <footer className="px-6 py-4 text-[10px] text-[var(--text-tertiary)] text-center flex items-center justify-center gap-4">
        <Link href="/privacy" className="hover:text-[var(--text-secondary)]">
          Privacy
        </Link>
        <Link href="/terms" className="hover:text-[var(--text-secondary)]">
          Terms
        </Link>
        <Link href="/dpa" className="hover:text-[var(--text-secondary)]">
          DPA
        </Link>
      </footer>
    </div>
  )
}
