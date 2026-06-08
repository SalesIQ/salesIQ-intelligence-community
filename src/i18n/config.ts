/**
 * i18n configuration for next-intl.
 *
 * Strategy: no URL prefix. Locale is read from a cookie ("salesiq_locale")
 * with a fallback to the Accept-Language header, with a final fallback to
 * the default locale.
 *
 * Adding a locale:
 *   1. Add the code to LOCALES below
 *   2. Create messages/<code>.json with the same keys as messages/en.json
 *   3. Update CONTRIBUTING.md → translations section
 */

export const LOCALES = ['en', 'fr'] as const
export type Locale = (typeof LOCALES)[number]

export const DEFAULT_LOCALE: Locale = 'en'

export const LOCALE_COOKIE = 'salesiq_locale'

export function isLocale(value: string | null | undefined): value is Locale {
  return value != null && (LOCALES as readonly string[]).includes(value)
}
