import "server-only"

import { err, ok, type Result } from "@/server/result"
import type { SubscriptionStatus } from "@/server/db"
import { logger } from "@/server/observability/logger"

import type { PlanTier } from "../config/plans"
import { effectivePlan } from "../domain/entitlements"
import type { SubscriptionRepository } from "../repositories/subscription.repository"
import type { StripeGateway } from "../stripe-gateway"

/**
 * Billing service (FT-100 · ADR-003) — the workflow owner for subscriptions. Owns the mirror table (via
 * the repo port) and reaches Stripe only through the injected {@link StripeGateway}, so it never imports
 * the SDK. Never throws across its boundary (`Result`); framework-independent + unit-tested with fakes.
 *
 * Stripe is authoritative — this service only mirrors derived state. `getPlan` fails **closed** to
 * `FREE` (a mirror read error never silently grants Pro). Webhook handling is idempotent: it upserts the
 * latest state keyed by user, so a Stripe retry re-applies the same result.
 */

export type BillingErrorCode = "INVALID_SIGNATURE" | "NO_CUSTOMER" | "INTERNAL"
export interface BillingError {
  readonly code: BillingErrorCode
  /** Server-side logging only — never sent to a client. */
  readonly cause?: unknown
}
const billingError = (code: BillingErrorCode, cause?: unknown): BillingError => ({ code, cause })

/** The read model the billing UI renders (effective tier + period/cancel info). */
export interface BillingView {
  readonly plan: PlanTier
  readonly status: SubscriptionStatus | null
  readonly currentPeriodEnd: Date | null
  readonly cancelAtPeriodEnd: boolean
  /** Whether the user has a Stripe customer yet (gates the Customer Portal button). */
  readonly hasCustomer: boolean
}

export interface BillingService {
  /** Effective tier for entitlement/quota decisions; never throws, `FREE` on any error. */
  getPlan(userId: string): Promise<PlanTier>
  getSubscriptionView(userId: string): Promise<Result<BillingView, BillingError>>
  createCheckout(
    userId: string,
    input: { email: string; successUrl: string; cancelUrl: string },
  ): Promise<Result<{ url: string }, BillingError>>
  createPortal(
    userId: string,
    input: { returnUrl: string },
  ): Promise<Result<{ url: string }, BillingError>>
  handleWebhookEvent(input: {
    rawBody: string
    signature: string
  }): Promise<Result<{ handled: boolean }, BillingError>>
}

export function createBillingService({
  repo,
  stripe,
}: {
  repo: SubscriptionRepository
  stripe: StripeGateway
}): BillingService {
  return {
    async getPlan(userId) {
      const found = await repo.findByUser({ userId })
      if (!found.ok) {
        logger.error(new Error("billing getPlan read failed; defaulting to FREE"))
        return "FREE"
      }
      return effectivePlan(found.value)
    },

    async getSubscriptionView(userId) {
      const found = await repo.findByUser({ userId })
      if (!found.ok) return err(billingError("INTERNAL", found.error))
      const sub = found.value
      return ok({
        plan: effectivePlan(sub),
        status: sub?.status ?? null,
        currentPeriodEnd: sub?.currentPeriodEnd ?? null,
        cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
        hasCustomer: sub?.stripeCustomerId != null,
      })
    },

    async createCheckout(userId, { email, successUrl, cancelUrl }) {
      const existing = await repo.findByUser({ userId })
      if (!existing.ok) return err(billingError("INTERNAL", existing.error))

      try {
        let customerId = existing.value?.stripeCustomerId
        if (!customerId) {
          // First interaction with Stripe: create the customer and persist the link now (plan stays
          // FREE until the confirming webhook), so the Portal + webhook can resolve this user later.
          const created = await stripe.createCustomer({ userId, email })
          customerId = created.customerId
          const saved = await repo.upsertByUser({
            userId,
            data: {
              stripeCustomerId: customerId,
              stripeSubscriptionId: null,
              plan: "FREE",
              status: "INCOMPLETE",
              currentPeriodEnd: null,
              cancelAtPeriodEnd: false,
            },
          })
          if (!saved.ok) return err(billingError("INTERNAL", saved.error))
        }

        const session = await stripe.createCheckoutSession({
          customerId,
          userId,
          successUrl,
          cancelUrl,
        })
        return ok(session)
      } catch (cause) {
        return err(billingError("INTERNAL", cause))
      }
    },

    async createPortal(userId, { returnUrl }) {
      const existing = await repo.findByUser({ userId })
      if (!existing.ok) return err(billingError("INTERNAL", existing.error))
      const customerId = existing.value?.stripeCustomerId
      if (!customerId) return err(billingError("NO_CUSTOMER"))

      try {
        const session = await stripe.createPortalSession({ customerId, returnUrl })
        return ok(session)
      } catch (cause) {
        return err(billingError("INTERNAL", cause))
      }
    },

    async handleWebhookEvent({ rawBody, signature }) {
      const parsed = stripe.parseWebhookEvent({ rawBody, signature })
      if (!parsed.ok) return err(billingError("INVALID_SIGNATURE"))
      const event = parsed.value
      if (event.type === "ignored") return ok({ handled: false })

      // Resolve the user: prefer the mirrored row by customer id, fall back to subscription metadata.
      const byCustomer = await repo.findByCustomerId({
        stripeCustomerId: event.data.stripeCustomerId,
      })
      if (!byCustomer.ok) return err(billingError("INTERNAL", byCustomer.error))
      const userId = byCustomer.value?.userId ?? event.data.userId
      if (!userId) {
        // Can't link the event to a user — ack (200) so Stripe stops retrying, but log for follow-up.
        logger.warn("stripe webhook could not be linked to a user", {
          event: "billing_webhook_unlinked",
          stripeCustomerId: event.data.stripeCustomerId,
        })
        return ok({ handled: false })
      }

      const data =
        event.type === "subscription.deleted"
          ? {
              stripeCustomerId: event.data.stripeCustomerId,
              stripeSubscriptionId: null,
              plan: "FREE" as const,
              status: "CANCELED" as SubscriptionStatus,
              currentPeriodEnd: null,
              cancelAtPeriodEnd: false,
            }
          : {
              stripeCustomerId: event.data.stripeCustomerId,
              stripeSubscriptionId: event.data.stripeSubscriptionId,
              plan: event.data.plan,
              status: event.data.status,
              currentPeriodEnd: event.data.currentPeriodEnd,
              cancelAtPeriodEnd: event.data.cancelAtPeriodEnd,
            }

      const write = await repo.upsertByUser({ userId, data })
      if (!write.ok) return err(billingError("INTERNAL", write.error))

      logger.info("billing subscription synced", {
        event: "billing_subscription_synced",
        userId,
        plan: data.plan,
        status: data.status,
      })
      return ok({ handled: true })
    },
  }
}
