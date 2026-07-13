"use client"

import { Menu, X } from "lucide-react"
import { useTranslations } from "next-intl"
import Link from "next/link"
import { useId, useState } from "react"

import { Button } from "@/components/ui/button"
import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { cn } from "@/lib/utils"

import { MARKETING_NAV } from "../_config/nav"

/**
 * Mobile navigation (FT-110). The only interactive part of the header, so it is an isolated client leaf
 * (the header itself stays a Server Component). A disclosure button toggles a panel of the same nav
 * items + auth CTAs; tapping any link closes it. Accessible: `aria-expanded` + `aria-controls` on the
 * trigger, `Escape` closes, focus-visible rings from the Button. Shown only below `md` (header renders
 * the inline nav above that).
 */
export function MobileNav() {
  const t = useTranslations("marketing")
  const [open, setOpen] = useState(false)
  const panelId = useId()

  return (
    <div className="md:hidden">
      <Button
        variant="ghost"
        size="icon"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={t(open ? "nav.close" : "nav.open")}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X className="size-5" /> : <Menu className="size-5" />}
      </Button>

      <div
        id={panelId}
        hidden={!open}
        className={cn(
          "absolute inset-x-0 top-full border-b border-border bg-background/95 backdrop-blur",
          "shadow-sm",
        )}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false)
        }}
      >
        <nav aria-label={t("nav.mobileLabel")} className="flex flex-col gap-1 p-4">
          {MARKETING_NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              {t(`nav.${item.labelKey}`)}
            </Link>
          ))}
          <div className="mt-2 flex flex-col gap-2 border-t border-border pt-3">
            <Button asChild variant="outline" size="lg" onClick={() => setOpen(false)}>
              <Link href={AUTH_ROUTES.login}>{t("nav.login")}</Link>
            </Button>
            <Button asChild size="lg" onClick={() => setOpen(false)}>
              <Link href={AUTH_ROUTES.register}>{t("nav.getStarted")}</Link>
            </Button>
          </div>
        </nav>
      </div>
    </div>
  )
}
