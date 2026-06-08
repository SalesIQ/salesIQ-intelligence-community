import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { isLocale, LOCALE_COOKIE } from '@/i18n/config'

/**
 * Set the user's preferred locale.
 *
 * POST /api/locale  body: { locale: "en" | "fr" }
 *
 * Stores a long-lived cookie that subsequent requests resolve via the
 * next-intl request config (see src/i18n/request.ts).
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  const locale = body?.locale
  if (!isLocale(locale)) {
    return NextResponse.json({ error: 'Unsupported locale' }, { status: 400 })
  }

  const cookieStore = await cookies()
  cookieStore.set(LOCALE_COOKIE, locale, {
    path: '/',
    maxAge: 60 * 60 * 24 * 365, // 1 year
    sameSite: 'lax',
    httpOnly: false, // readable by client so the language switcher can pre-select
  })

  return NextResponse.json({ ok: true, locale })
}

/**
 * Read the current locale (echoes the cookie).
 */
export async function GET() {
  const cookieStore = await cookies()
  const current = cookieStore.get(LOCALE_COOKIE)?.value
  return NextResponse.json({ locale: isLocale(current) ? current : null })
}
