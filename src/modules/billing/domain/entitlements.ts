import type { PlanTier } from "../config/plans"
import type { SubscriptionView } from "../repositories/subscription.repository"

/**
 * Pure entitlement rules (FT-100). The mirror table records the raw Stripe state; these functions turn it
 * into the ONE question the rest of the app asks — "which tier does this user effectively have right
 * now?". Kept pure + separate so the gate is unit-tested without a DB or Stripe.
 *
 * A `PRO` row only grants Pro while the subscription is live (`ACTIVE`/`TRIALING`). A `PAST_DUE`,
 * `CANCELED`, `UNPAID`, … row falls back to `FREE` — payment lapses lose access immediately, matching
 * "subscription status controls access to premium features" (exit criteria).
 */

const LIVE_STATUSES = new Set(["ACTIVE", "TRIALING"])

/** The tier a subscription row currently grants. `null` row (no billing record) = `FREE`. */
export const effectivePlan = (sub: SubscriptionView | null): PlanTier => {
  if (!sub) return "FREE"
  if (sub.plan === "PRO" && LIVE_STATUSES.has(sub.status)) return "PRO"
  return "FREE"
}

/** True when the user is on a live Pro subscription. */
export const isProActive = (sub: SubscriptionView | null): boolean => effectivePlan(sub) === "PRO"
