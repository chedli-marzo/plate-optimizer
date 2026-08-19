import type { BillingErrorCode } from "./services/billing.service"

/**
 * Presentation for each {@link BillingErrorCode} (FT-100) — the single source the transports read:
 * routes/actions take `.status` (HTTP) and `.key` (an i18n key under the `billing` namespace).
 * `satisfies Record<…>` makes a new code fail to compile until it has a presentation. `INVALID_SIGNATURE`
 * is a 400 (a webhook with a bad/absent signature is a malformed request, never trusted).
 */
export const billingErrorPresentation = {
  INVALID_SIGNATURE: { status: 400, key: "errors.invalidSignature" },
  NO_CUSTOMER: { status: 409, key: "errors.noCustomer" },
  INTERNAL: { status: 500, key: "errors.generic" },
} satisfies Record<BillingErrorCode, { status: number; key: string }>
