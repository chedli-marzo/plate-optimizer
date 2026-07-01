/**
 * i18n configuration — safe to import from both client and server (no server-only
 * APIs here). Locale is resolved from a cookie (MVP: no URL `[locale]` routing).
 */
export const LOCALES = ["en", "fr"] as const

export type Locale = (typeof LOCALES)[number]

export const DEFAULT_LOCALE: Locale = "en"

export const LOCALE_COOKIE = "LOCALE"

export function isLocale(value: string | undefined): value is Locale {
  return value !== undefined && LOCALES.includes(value as Locale)
}
