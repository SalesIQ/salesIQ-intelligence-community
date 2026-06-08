import type { Locale } from '@/i18n/config'
import { DEFAULT_LOCALE } from '@/i18n/config'
import type { CadencePrompts } from './types'
import { cadencePromptsEn } from './en'
import { cadencePromptsFr } from './fr'

const REGISTRY: Record<Locale, CadencePrompts> = {
  en: cadencePromptsEn,
  fr: cadencePromptsFr,
}

/**
 * Return the cadence prompt templates for the given locale.
 *
 * Falls back to DEFAULT_LOCALE for any unrecognized value (defensive — should
 * never happen since Workspace.locale is constrained to known codes).
 */
export function getCadencePrompts(locale: string | null | undefined): CadencePrompts {
  if (locale && locale in REGISTRY) return REGISTRY[locale as Locale]
  return REGISTRY[DEFAULT_LOCALE]
}

export type { CadencePrompts, SenderProfile, ContactContext, CadencePromptInputs } from './types'
