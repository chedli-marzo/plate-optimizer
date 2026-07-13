/**
 * `billing` module barrel (FT-100) — the sanctioned surface for the transport layer (pricing page,
 * settings billing section, checkout/portal actions, webhook route) and the DI composition root.
 * Services + their view/error types, the error presentation, and the client-safe plan config.
 *
 * NOTE: the services are `server-only`. A CLIENT component that needs plan numbers/price must import
 * from `@/modules/billing/config/plans` (a leaf) — NOT this barrel — or it drags a server-only service
 * into the browser bundle (the FT-090 `PreferencesForm` precedent). Repos + the Stripe adapter are
 * module-internal; DI imports their binders from the leaf paths directly.
 */
export {
  createBillingService,
  type BillingService,
  type BillingError,
  type BillingErrorCode,
  type BillingView,
} from "./services/billing.service"
export {
  createUsageLimitService,
  type UsageLimitService,
  type PlanPort,
  type QuotaErrorCode,
} from "./services/usage-limit.service"
export { billingErrorPresentation } from "./map-billing-error"
export { PLAN_LIMITS, PRO_PRICE, PLAN_TIERS, type PlanTier, type PlanLimits } from "./config/plans"
export { effectivePlan, isProActive } from "./domain/entitlements"
