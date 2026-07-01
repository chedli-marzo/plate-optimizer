"use server"

import { cookies } from "next/headers"

import { type Locale, LOCALE_COOKIE } from "@/i18n/config"

/**
 * Persists the chosen locale in a cookie (MVP: cookie-based, no URL routing).
 * A Server Action so the client never mutates `document.cookie` directly.
 */
export async function setLocale(locale: Locale): Promise<void> {
  const store = await cookies()
  store.set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  })
}
