import type { Locale } from "./config"

import enMessages from "../../messages/en.json"

/**
 * Message catalog shape (inferred from the English source of truth). Every locale file
 * must match this structure.
 */
export type Messages = typeof enMessages

/**
 * Load a locale's message catalog outside a request context.
 *
 * next-intl's request config resolves the locale from a cookie, so it can't render for
 * an explicit locale (e.g. a user's stored preference when sending email). This loader +
 * `createTranslator` give context-free, explicitly-localed rendering — the pattern
 * next-intl recommends for email.
 */
export async function loadMessages(locale: Locale): Promise<Messages> {
  if (locale === "en") return enMessages
  return (await import(`../../messages/${locale}.json`)).default as Messages
}
