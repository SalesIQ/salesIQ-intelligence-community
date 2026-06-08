import { getRequestConfig } from 'next-intl/server'
import { cookies, headers } from 'next/headers'
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, LOCALES, type Locale } from './config'

/**
 * Server-side locale resolution for next-intl.
 *
 * Priority:
 *   1. Cookie "salesiq_locale" if it names a supported locale
 *   2. Accept-Language header, first supported match
 *   3. DEFAULT_LOCALE (currently "en")
 */
async function detectLocale(): Promise<Locale> {
  const cookieStore = await cookies()
  const cookieLocale = cookieStore.get(LOCALE_COOKIE)?.value
  if (isLocale(cookieLocale)) return cookieLocale

  const headerStore = await headers()
  const acceptLanguage = headerStore.get('accept-language') ?? ''
  for (const candidate of acceptLanguage.split(',')) {
    const code = candidate.trim().split(';')[0]?.split('-')[0]?.toLowerCase()
    if (isLocale(code)) return code
  }

  return DEFAULT_LOCALE
}

export default getRequestConfig(async () => {
  const locale = await detectLocale()
  const messages = (await import(`../../messages/${locale}.json`)).default
  return { locale, messages }
})

export { LOCALES, DEFAULT_LOCALE, type Locale }
