import { describe, expect, it } from "vitest"

import type { SubscriptionView } from "../repositories/subscription.repository"
import { effectivePlan, isProActive } from "./entitlements"

/**
 * FT-100. The entitlement gate: a subscription row grants PRO only while live (ACTIVE/TRIALING); every
 * lapsed/incomplete status — and a missing row — falls back to FREE, so a payment lapse revokes access.
 */
const sub = (over: Partial<SubscriptionView> = {}): SubscriptionView => ({
  id: "sub_1",
  userId: "user_1",
  stripeCustomerId: "cus_1",
  stripeSubscriptionId: "stripe_sub_1",
  plan: "PRO",
  status: "ACTIVE",
  currentPeriodEnd: new Date("2026-08-01T00:00:00Z"),
  cancelAtPeriodEnd: false,
  ...over,
})

describe("effectivePlan", () => {
  it("returns FREE when there is no subscription row", () => {
    expect(effectivePlan(null)).toBe("FREE")
  })

  it.each(["ACTIVE", "TRIALING"] as const)("grants PRO for a live %s Pro row", (status) => {
    expect(effectivePlan(sub({ status }))).toBe("PRO")
    expect(isProActive(sub({ status }))).toBe(true)
  })

  it.each([
    "PAST_DUE",
    "CANCELED",
    "UNPAID",
    "INCOMPLETE",
    "INCOMPLETE_EXPIRED",
    "PAUSED",
  ] as const)("falls back to FREE for a non-live %s Pro row", (status) => {
    expect(effectivePlan(sub({ status }))).toBe("FREE")
    expect(isProActive(sub({ status }))).toBe(false)
  })

  it("returns FREE for a FREE-plan row regardless of status", () => {
    expect(effectivePlan(sub({ plan: "FREE", status: "ACTIVE" }))).toBe("FREE")
  })
})
