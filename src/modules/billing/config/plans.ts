/**
 * Typed, config-driven plan tiers (FT-100 · ADR-009). The **single source of truth** for what each plan
 * allows. Deliberately in code (not the DB): reviewable in PRs, type-safe, and swappable without a
 * migration — the `Subscription.plan` column only stores WHICH tier a user is on, never the limits.
 *
 * Client-safe: no `server-only` / DB import, so the pricing page + upgrade prompts can read it. The tier
 * union matches the Prisma `Plan` enum values structurally (`"FREE" | "PRO"`) — a `Plan` from
 * `@/server/db` is assignable to {@link PlanTier} without coupling this file to the server-only barrel.
 * `null` limit = unlimited. Tune these numbers here after user feedback (P1); BUSINESS is deferred.
 */
export const PLAN_TIERS = ["FREE", "PRO"] as const
export type PlanTier = (typeof PLAN_TIERS)[number]

export interface PlanLimits {
  /** Max non-deleted projects a user may own. `null` = unlimited. */
  readonly maxProjects: number | null
  /** Max nesting runs the user may start within a calendar month. `null` = unlimited. */
  readonly maxRunsPerMonth: number | null
  /** Whether the plan may generate/download PDF reports. */
  readonly reports: boolean
  /** Whether the plan may run ACCURATE true-shape nesting (FT-170); FAST is always available. */
  readonly accurateNesting: boolean
}

export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  FREE: { maxProjects: 3, maxRunsPerMonth: 10, reports: false, accurateNesting: false },
  PRO: { maxProjects: null, maxRunsPerMonth: null, reports: true, accurateNesting: true },
}

/** Display price for the Pro plan (the real charge is the Stripe Price behind `STRIPE_PRICE_PRO`). */
export const PRO_PRICE = { amount: 24, currency: "EUR" } as const

/** True when the tier has no cap on `limit` (unlimited). */
export const isUnlimited = (limit: number | null): limit is null => limit === null
