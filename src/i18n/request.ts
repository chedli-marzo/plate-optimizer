import { cookies } from "next/headers"
import { getRequestConfig } from "next-intl/server"

import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE } from "@/i18n/config"

/**
 * Resolves the active locale from the `LOCALE` cookie (falling back to the default)
 * and loads its message catalog. Server-side; used by the next-intl plugin.
 */
export default getRequestConfig(async () => {
  const store = await cookies()
  const candidate = store.get(LOCALE_COOKIE)?.value
  const locale = isLocale(candidate) ? candidate : DEFAULT_LOCALE

  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  }
})
