/**
 * Public marketing route paths (FT-110). Client-safe (no server-only / env import) so nav + CTA leaves
 * can import them. These are the only routes served by the `(marketing)` route group; `/` is the landing
 * page (the route group does not affect the URL). Auth entry points live in `@/modules/auth` — link there
 * via `AUTH_ROUTES`, never hardcode.
 */
export const MARKETING_ROUTES = {
  home: "/",
  pricing: "/pricing",
  faq: "/faq",
  blog: "/blog",
  sampleReport: "/sample-report",
} as const

export type MarketingRoute = (typeof MARKETING_ROUTES)[keyof typeof MARKETING_ROUTES]

/** Ordered list of public marketing URLs — the single source for the sitemap + route tests. */
export const MARKETING_PUBLIC_PATHS: readonly string[] = [
  MARKETING_ROUTES.home,
  MARKETING_ROUTES.pricing,
  MARKETING_ROUTES.faq,
  MARKETING_ROUTES.blog,
  MARKETING_ROUTES.sampleReport,
]
