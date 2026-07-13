import { NextResponse } from "next/server"

import { billingErrorPresentation } from "@/modules/billing"
import { billingService } from "@/server/di"
import { logger } from "@/server/observability/logger"
import { withRequestContext } from "@/server/observability/with-request-context"

/**
 * Stripe webhook (FT-100 · ADR-003). The ONLY unauthenticated write endpoint: it carries no session —
 * the `stripe-signature` header verified against `STRIPE_WEBHOOK_SECRET` IS the authentication (done
 * inside `billingService.handleWebhookEvent` via the gateway). Thin transport: read the RAW body
 * (`request.text()` — signature verification needs the exact bytes, so it must never be JSON-parsed
 * first), delegate, map the `Result`.
 *
 * Handling is idempotent (state-mirroring upsert), so a Stripe retry is safe. A missing/invalid
 * signature → 400 (never trusted); an unlinkable-but-valid event still → 200 so Stripe stops retrying.
 * `runtime = "nodejs"` — the Stripe SDK uses Node `crypto` for signature verification.
 */
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = withRequestContext(async (request: Request): Promise<NextResponse> => {
  const signature = request.headers.get("stripe-signature")
  if (!signature) {
    return NextResponse.json({ error: "INVALID_SIGNATURE" }, { status: 400 })
  }

  const rawBody = await request.text()
  const result = await billingService.handleWebhookEvent({ rawBody, signature })

  if (!result.ok) {
    const { status } = billingErrorPresentation[result.error.code]
    if (status >= 500) {
      logger.error(result.error.cause ?? new Error(`stripe webhook error: ${result.error.code}`))
    }
    return NextResponse.json({ error: result.error.code }, { status })
  }

  return NextResponse.json({ received: true }, { status: 200 })
})
