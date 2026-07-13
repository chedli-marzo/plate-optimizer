import { MARKETING_ROUTES } from "./routes"

/**
 * Marketing top-nav items (FT-110). `labelKey` is relative to the `marketing.nav` i18n namespace.
 * Client-safe (imported by the mobile-nav leaf). Auth CTAs (Login / Get Started) are rendered directly
 * by the header from `AUTH_ROUTES`, not listed here. "Features" targets the landing-page `#features`
 * anchor; the rest are dedicated indexable pages.
 */
export interface MarketingNavItem {
  readonly href: string
  readonly labelKey: string
}

export const MARKETING_NAV: readonly MarketingNavItem[] = [
  { href: `${MARKETING_ROUTES.home}#features`, labelKey: "features" },
  { href: MARKETING_ROUTES.pricing, labelKey: "pricing" },
  { href: MARKETING_ROUTES.blog, labelKey: "blog" },
  { href: MARKETING_ROUTES.faq, labelKey: "faq" },
]
