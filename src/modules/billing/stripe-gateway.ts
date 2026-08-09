import type { Result } from "@/server/result"
import type { SubscriptionStatus } from "@/server/db"

import type { PlanTier } from "./config/plans"

/**
 * The Stripe seam (FT-100 · ADR-003). A narrow port that isolates the `stripe` SDK behind a normalized,
 * provider-agnostic contract — the same discipline as the S3 storage driver. The `BillingService` and
 * the webhook route depend on THIS interface; only the adapter (`stripe-adapter.ts`, wired in DI) imports
 * `stripe`. Swapping Stripe (or faking it in tests) touches one file.
 *
 * Webhook events are normalized into a small {@link BillingEvent} union so the service never sees a raw
 * `Stripe.Event`. Card data never crosses this boundary (hosted Checkout).
 */

/** The derived subscription state a webhook carries into our mirror table. */
export interface SubscriptionSnapshot {
  readonly stripeCustomerId: string
  readonly stripeSubscriptionId: string
  /** From subscription metadata — a fallback to link the row when it isn't found by customer id. */
  readonly userId: string | null
  /** We sell a single paid product, so any live subscription maps to `PRO`. */
  readonly plan: PlanTier
  readonly status: SubscriptionStatus
  readonly currentPeriodEnd: Date | null
  readonly cancelAtPeriodEnd: boolean
}

export type BillingEvent =
  | { readonly type: "subscription.upserted"; readonly data: SubscriptionSnapshot }
  | {
      readonly type: "subscription.deleted"
      readonly data: {
        readonly stripeCustomerId: string
        readonly stripeSubscriptionId: string
        readonly userId: string | null
      }
    }
  /** A verified event we don't act on — the route still returns 200 so Stripe stops retrying. */
  | { readonly type: "ignored" }

export interface StripeGateway {
  /** Create a Stripe customer for a user (tagged with `userId` metadata for webhook linkage). */
  createCustomer(input: { userId: string; email: string }): Promise<{ customerId: string }>
  /** A hosted subscription Checkout session for the Pro price; returns the redirect URL. */
  createCheckoutSession(input: {
    customerId: string
    userId: string
    successUrl: string
    cancelUrl: string
  }): Promise<{ url: string }>
  /** A Customer Portal session (manage/cancel); returns the redirect URL. */
  createPortalSession(input: { customerId: string; returnUrl: string }): Promise<{ url: string }>
  /** Verify the signature and normalize the event; `INVALID_SIGNATURE` when verification fails. */
  parseWebhookEvent(input: {
    rawBody: string
    signature: string
  }): Result<BillingEvent, "INVALID_SIGNATURE">
}
