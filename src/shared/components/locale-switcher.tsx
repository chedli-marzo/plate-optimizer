"use client"

import { Languages } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useRouter } from "next/navigation"
import { useTransition } from "react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { setLocale } from "@/i18n/actions"
import { type Locale, LOCALES } from "@/i18n/config"

export function LocaleSwitcher() {
  const activeLocale = useLocale()
  const t = useTranslations("locale")
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  const selectLocale = (locale: Locale) => {
    // Cookie-based locale (MVP, no URL routing) via Server Action; refresh so the
    // server re-renders with the new catalog.
    startTransition(async () => {
      await setLocale(locale)
      router.refresh()
    })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t("label")} disabled={isPending}>
          <Languages className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {LOCALES.map((locale) => (
          <DropdownMenuCheckboxItem
            key={locale}
            checked={locale === activeLocale}
            onCheckedChange={() => selectLocale(locale)}
          >
            {t(locale)}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
