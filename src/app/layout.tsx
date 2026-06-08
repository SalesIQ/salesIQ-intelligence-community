import type { Metadata } from 'next'
import { DM_Sans, Outfit } from 'next/font/google'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { Toaster } from 'react-hot-toast'
import { NextIntlClientProvider } from 'next-intl'
import { getLocale, getMessages } from 'next-intl/server'
import './globals.css'
import Nav from '@/components/Nav'
import LayoutShell from '@/components/LayoutShell'
import ThemeProvider from '@/components/ThemeProvider'
import CallStateProvider from '@/components/CallStateProvider'
import { getCurrentUserId } from '@/lib/auth'
import { getConnectionStatus, pathRequiresOnboarding } from '@/lib/onboarding'

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-dm-sans',
  weight: ['400', '500', '600', '700'],
})
const outfit = Outfit({
  subsets: ['latin'],
  variable: '--font-outfit',
  weight: ['400', '500', '600', '700', '800'],
})

export const metadata: Metadata = {
  title: 'SalesIQ — Intelligence',
  description: 'AI-powered B2B sales intelligence platform',
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const pipelineNewCount = 0
  const locale = await getLocale()
  const messages = await getMessages()

  // Onboarding gate: until the user has connected an email account AND
  // LinkedIn, every app page is redirected to the connections settings page.
  // Auth, legal and /settings pages stay reachable (see pathRequiresOnboarding).
  const pathname = (await headers()).get('x-pathname') ?? ''
  if (pathRequiresOnboarding(pathname)) {
    const userId = await getCurrentUserId()
    if (userId) {
      const { complete } = await getConnectionStatus(userId)
      if (!complete) redirect('/settings/connections')
    }
  }

  return (
    <html
      lang={locale}
      className={`${dmSans.variable} ${outfit.variable} h-full antialiased`}
      data-theme="dark"
    >
      <body className="min-h-full font-[family-name:var(--font-dm-sans)]">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <ThemeProvider>
            <CallStateProvider>
              <Nav pipelineNewCount={pipelineNewCount} />
              <LayoutShell>{children}</LayoutShell>
            </CallStateProvider>
            <Toaster
              position="bottom-right"
              toastOptions={{
                style: {
                  background: 'var(--toast-bg)',
                  color: 'var(--toast-color)',
                  border: '1px solid var(--toast-border)',
                  fontSize: '13px',
                  borderRadius: '12px',
                  boxShadow: '0 8px 32px rgba(0, 0, 0, 0.2)',
                  backdropFilter: 'blur(20px)',
                },
                success: { iconTheme: { primary: '#34d399', secondary: 'var(--toast-bg)' } },
                error: { iconTheme: { primary: '#f87171', secondary: 'var(--toast-bg)' } },
              }}
            />
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  )
}
