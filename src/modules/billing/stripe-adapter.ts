import "server-only"

import Stripe from "stripe"

import { err, ok } from "@/server/result"
import type { SubscriptionStatus } from "@/server/db"

import type { BillingEvent, StripeGateway, SubscriptionSnapshot } from "./stripe-gateway"

/**
 * The real {@link StripeGateway} (FT-100 · ADR-003) — the ONLY module file that imports `stripe`.
 * `server-only`: the secret key must never reach the browser. Constructed in DI with the SDK client, the
 * Pro price id, and the webhook signing secret. No `apiVersion` is pinned — the SDK uses its bundled
 * default, so an SDK upgrade moves the version deliberately (via lockfile), not silently per-request.
 */

// Stripe's subscription.status → our mirror enum (exhaustive over the 8 Stripe values).
const STATUS_MAP: Record<Stripe.Subscription.Status, SubscriptionStatus> = {
  active: "ACTIVE",
  trialing: "TRIALING",
  past_due: "PAST_DUE",
  canceled: "CANCELED",
  unpaid: "UNPAID",
  paused: "PAUSED",
  incomplete: "INCOMPLETE",
  incomplete_expired: "INCOMPLETE_EXPIRED",
}

const customerIdOf = (customer: string | Stripe.Customer | Stripe.DeletedCustomer): string =>
  typeof customer === "string" ? customer : customer.id

const toSnapshot = (sub: Stripe.Subscription): SubscriptionSnapshot => {
  // In the current API `current_period_end` lives on the subscription item, not the subscription.
  const periodEndUnix = sub.items.data[0]?.current_period_end ?? null
  return {
    stripeCustomerId: customerIdOf(sub.customer),
    stripeSubscriptionId: sub.id,
    userId: sub.metadata?.userId ?? null,
    plan: "PRO",
    status: STATUS_MAP[sub.status],
    currentPeriodEnd: periodEndUnix === null ? null : new Date(periodEndUnix * 1000),
    cancelAtPeriodEnd: sub.cancel_at_period_end,
  }
}

export function createStripeGateway({
  client,
  priceProId,
  webhookSecret,
}: {
  client: Stripe
  priceProId: string
  webhookSecret: string
}): StripeGateway {
  return {
    async createCustomer({ userId, email }) {
      const customer = await client.customers.create({ email, metadata: { userId } })
      return { customerId: customer.id }
    },

    async createCheckoutSession({ customerId, userId, successUrl, cancelUrl }) {
      const session = await client.checkout.sessions.create({
        mode: "subscription",
        customer: customerId,
        line_items: [{ price: priceProId, quantity: 1 }],
        success_url: successUrl,
        cancel_url: cancelUrl,
        client_reference_id: userId,
        subscription_data: { metadata: { userId } },
        allow_promotion_codes: true,
      })
      if (!session.url) throw new Error("Stripe Checkout session returned no url")
      return { url: session.url }
    },

    async createPortalSession({ customerId, returnUrl }) {
      const session = await client.billingPortal.sessions.create({
        customer: customerId,
        return_url: returnUrl,
      })
      return { url: session.url }
    },

    parseWebhookEvent({ rawBody, signature }) {
      let event: Stripe.Event
      try {
        event = client.webhooks.constructEvent(rawBody, signature, webhookSecret)
      } catch {
        // Bad/missing signature, or the secret doesn't match — never trust the payload.
        return err("INVALID_SIGNATURE" as const)
      }

      switch (event.type) {
        case "customer.subscription.created":
        case "customer.subscription.updated":
          return ok<BillingEvent>({
            type: "subscription.upserted",
            data: toSnapshot(event.data.object),
          })
        case "customer.subscription.deleted": {
          const sub = event.data.object
          return ok<BillingEvent>({
            type: "subscription.deleted",
            data: {
              stripeCustomerId: customerIdOf(sub.customer),
              stripeSubscriptionId: sub.id,
              userId: sub.metadata?.userId ?? null,
            },
          })
        }
        default:
          return ok<BillingEvent>({ type: "ignored" })
      }
    },
  }
}
