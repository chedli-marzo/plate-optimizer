"use server"

import { billingErrorPresentation } from "@/modules/billing"
import { env } from "@/config/env"
import { requireUser } from "@/server/auth/session"
import { billingService } from "@/server/di"
import { logger } from "@/server/observability/logger"

/**
 * Billing Server Actions (FT-100). App glue: authenticate (`requireUser`, always the **session** user —
 * no id from the client), delegate to `billingService`, return the Stripe-hosted URL for the client to
 * redirect to. `error` values are i18n keys under the `billing` namespace. Absolute redirect URLs are
 * built from `BETTER_AUTH_URL` (the canonical app origin).
 */

export type BillingRedirectResult =
  { readonly ok: true; readonly url: string } | { readonly ok: false; readonly error: string }

const BILLING_PATH = "/dashboard/billing"

/** Start Stripe Checkout for the Pro plan; returns the hosted Checkout URL. */
export async function startCheckoutAction(): Promise<BillingRedirectResult> {
  const session = await requireUser()

  try {
    const base = env.BETTER_AUTH_URL
    const result = await billingService.createCheckout(session.user.id, {
      email: session.user.email,
      successUrl: `${base}${BILLING_PATH}?checkout=success`,
      cancelUrl: `${base}${BILLING_PATH}?checkout=cancel`,
    })
    if (!result.ok) {
      logger.warn("checkout start rejected", {
        event: "billing_checkout_rejected",
        userId: session.user.id,
      })
      return { ok: false, error: billingErrorPresentation[result.error.code].key }
    }
    return { ok: true, url: result.value.url }
  } catch (error) {
    logger.error(
      "checkout start failed",
      { event: "billing_checkout_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown checkout error"),
    )
    return { ok: false, error: "errors.generic" }
  }
}

/** Open the Stripe Customer Portal (manage / cancel); returns the portal URL. */
export async function openBillingPortalAction(): Promise<BillingRedirectResult> {
  const session = await requireUser()

  try {
    const result = await billingService.createPortal(session.user.id, {
      returnUrl: `${env.BETTER_AUTH_URL}${BILLING_PATH}`,
    })
    if (!result.ok) {
      return { ok: false, error: billingErrorPresentation[result.error.code].key }
    }
    return { ok: true, url: result.value.url }
  } catch (error) {
    logger.error(
      "billing portal failed",
      { event: "billing_portal_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown portal error"),
    )
    return { ok: false, error: "errors.generic" }
  }
}
