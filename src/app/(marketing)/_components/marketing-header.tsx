import { getTranslations } from "next-intl/server"
import Link from "next/link"

import { LocaleSwitcher } from "@/components/locale-switcher"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button } from "@/components/ui/button"
import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"

import { MARKETING_NAV } from "../_config/nav"
import { MARKETING_ROUTES } from "../_config/routes"
import { Container } from "./container"
import { MarketingLogo } from "./marketing-logo"
import { MobileNav } from "./mobile-nav"
import { TrackedCta } from "./tracked-cta"

/**
 * Marketing site header (FT-110). Server Component — only the theme/locale dropdowns and the mobile nav
 * are client leaves. Sticky and translucent (always-on `backdrop-blur`, no scroll listener → zero extra
 * JS, no hydration cost) with a hairline bottom border. Inline nav collapses into {@link MobileNav}
 * below `md`. CTAs link to the real auth routes.
 */
export async function MarketingHeader() {
  const t = await getTranslations("marketing")

  return (
    <header className="sticky top-0 z-50 border-b border-border/60 bg-background/70 backdrop-blur-md">
      <Container>
        <div className="flex h-14 items-center justify-between gap-4">
          <Link
            href={MARKETING_ROUTES.home}
            className="rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            aria-label={t("nav.home")}
          >
            <MarketingLogo />
          </Link>

          <nav aria-label={t("nav.primary")} className="hidden items-center gap-1 md:flex">
            {MARKETING_NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                {t(`nav.${item.labelKey}`)}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-1">
            <LocaleSwitcher />
            <ThemeToggle />
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
              <Link href={AUTH_ROUTES.login}>{t("nav.login")}</Link>
            </Button>
            <TrackedCta
              href={AUTH_ROUTES.register}
              event="nav_get_started"
              className="hidden h-8 sm:inline-flex"
            >
              {t("nav.getStarted")}
            </TrackedCta>
            <MobileNav />
          </div>
        </div>
      </Container>
    </header>
  )
}
