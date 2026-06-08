'use client'

import { usePathname } from 'next/navigation'

export default function LayoutShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const isAuthPage =
    pathname === '/login' || pathname === '/signup' || pathname.startsWith('/login/')

  return (
    <div className={isAuthPage ? 'min-h-screen' : 'min-h-screen pt-14 md:pt-0 md:pl-[232px]'}>
      {children}
    </div>
  )
}
