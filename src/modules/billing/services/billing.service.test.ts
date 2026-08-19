import { beforeEach, describe, expect, it, vi } from "vitest"

import { err, ok } from "@/server/result"

import type { SubscriptionView } from "../repositories/subscription.repository"
import type { BillingEvent } from "../stripe-gateway"
import { createBillingService } from "./billing.service"

/**
 * Unit tests for the billing service (FT-100) with a fake repo + fake Stripe gateway (no SDK, no DB).
 * Covers the plan read (fail-closed to FREE), checkout customer reuse, portal without a customer, and
 * idempotent webhook state-mapping (upserted / deleted / ignored / bad signature).
 */
const row = (over: Partial<SubscriptionView> = {}): SubscriptionView => ({
  id: "sub_1",
  userId: "user_1",
  stripeCustomerId: "cus_1",
  stripeSubscriptionId: "stripe_sub_1",
  plan: "PRO",
  status: "ACTIVE",
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  ...over,
})

const makeRepo = () => ({ findByUser: vi.fn(), findByCustomerId: vi.fn(), upsertByUser: vi.fn() })
const makeStripe = () => ({
  createCustomer: vi.fn(),
  createCheckoutSession: vi.fn(),
  createPortalSession: vi.fn(),
  parseWebhookEvent: vi.fn(),
})

let repo: ReturnType<typeof makeRepo>
let stripe: ReturnType<typeof makeStripe>

beforeEach(() => {
  repo = makeRepo()
  stripe = makeStripe()
  repo.upsertByUser.mockResolvedValue(ok(row()))
})

const svc = () => createBillingService({ repo, stripe })

describe("getPlan", () => {
  it("returns PRO for a live Pro row, FREE for none, FREE on a read error (fail closed)", async () => {
    repo.findByUser.mockResolvedValueOnce(ok(row({ plan: "PRO", status: "ACTIVE" })))
    expect(await svc().getPlan("u")).toBe("PRO")
    repo.findByUser.mockResolvedValueOnce(ok(null))
    expect(await svc().getPlan("u")).toBe("FREE")
    repo.findByUser.mockResolvedValueOnce(err({ code: "QUERY_FAILED" }))
    expect(await svc().getPlan("u")).toBe("FREE")
  })
})

describe("createCheckout", () => {
  it("reuses an existing customer (no createCustomer) and returns the session url", async () => {
    repo.findByUser.mockResolvedValue(ok(row({ stripeCustomerId: "cus_existing" })))
    stripe.createCheckoutSession.mockResolvedValue({ url: "https://checkout" })

    const res = await svc().createCheckout("user_1", {
      email: "a@b.c",
      successUrl: "s",
      cancelUrl: "c",
    })

    expect(res.ok && res.value.url).toBe("https://checkout")
    expect(stripe.createCustomer).not.toHaveBeenCalled()
    expect(stripe.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: "cus_existing", userId: "user_1" }),
    )
  })

  it("creates + persists a customer on first checkout", async () => {
    repo.findByUser.mockResolvedValue(ok(null))
    stripe.createCustomer.mockResolvedValue({ customerId: "cus_new" })
    stripe.createCheckoutSession.mockResolvedValue({ url: "https://checkout" })

    const res = await svc().createCheckout("user_1", {
      email: "a@b.c",
      successUrl: "s",
      cancelUrl: "c",
    })

    expect(res.ok).toBe(true)
    expect(stripe.createCustomer).toHaveBeenCalledWith({ userId: "user_1", email: "a@b.c" })
    expect(repo.upsertByUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user_1",
        data: expect.objectContaining({ stripeCustomerId: "cus_new", plan: "FREE" }),
      }),
    )
  })
})

describe("createPortal", () => {
  it("returns NO_CUSTOMER when the user has never reached Stripe", async () => {
    repo.findByUser.mockResolvedValue(ok(null))
    const res = await svc().createPortal("user_1", { returnUrl: "r" })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("NO_CUSTOMER")
  })

  it("returns the portal url for a customer", async () => {
    repo.findByUser.mockResolvedValue(ok(row({ stripeCustomerId: "cus_1" })))
    stripe.createPortalSession.mockResolvedValue({ url: "https://portal" })
    const res = await svc().createPortal("user_1", { returnUrl: "r" })
    expect(res.ok && res.value.url).toBe("https://portal")
  })
})

describe("handleWebhookEvent", () => {
  it("rejects a bad signature", async () => {
    stripe.parseWebhookEvent.mockReturnValue(err("INVALID_SIGNATURE"))
    const res = await svc().handleWebhookEvent({ rawBody: "{}", signature: "bad" })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error.code).toBe("INVALID_SIGNATURE")
    expect(repo.upsertByUser).not.toHaveBeenCalled()
  })

  it("ignores an unhandled event without writing", async () => {
    stripe.parseWebhookEvent.mockReturnValue(ok<BillingEvent>({ type: "ignored" }))
    const res = await svc().handleWebhookEvent({ rawBody: "{}", signature: "ok" })
    expect(res.ok && res.value.handled).toBe(false)
    expect(repo.upsertByUser).not.toHaveBeenCalled()
  })

  it("mirrors an upserted subscription (plan/status) keyed by the customer's user", async () => {
    stripe.parseWebhookEvent.mockReturnValue(
      ok<BillingEvent>({
        type: "subscription.upserted",
        data: {
          stripeCustomerId: "cus_1",
          stripeSubscriptionId: "stripe_sub_1",
          userId: null,
          plan: "PRO",
          status: "ACTIVE",
          currentPeriodEnd: new Date("2026-08-01T00:00:00Z"),
          cancelAtPeriodEnd: false,
        },
      }),
    )
    repo.findByCustomerId.mockResolvedValue(ok(row({ userId: "user_1" })))

    const res = await svc().handleWebhookEvent({ rawBody: "{}", signature: "ok" })

    expect(res.ok && res.value.handled).toBe(true)
    expect(repo.upsertByUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user_1",
        data: expect.objectContaining({ plan: "PRO", status: "ACTIVE" }),
      }),
    )
  })

  it("downgrades to FREE/CANCELED on subscription.deleted", async () => {
    stripe.parseWebhookEvent.mockReturnValue(
      ok<BillingEvent>({
        type: "subscription.deleted",
        data: { stripeCustomerId: "cus_1", stripeSubscriptionId: "stripe_sub_1", userId: null },
      }),
    )
    repo.findByCustomerId.mockResolvedValue(ok(row({ userId: "user_1" })))

    await svc().handleWebhookEvent({ rawBody: "{}", signature: "ok" })

    expect(repo.upsertByUser).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user_1",
        data: expect.objectContaining({ plan: "FREE", status: "CANCELED" }),
      }),
    )
  })

  it("acks but does not write when the event can't be linked to a user", async () => {
    stripe.parseWebhookEvent.mockReturnValue(
      ok<BillingEvent>({
        type: "subscription.deleted",
        data: { stripeCustomerId: "cus_unknown", stripeSubscriptionId: "s", userId: null },
      }),
    )
    repo.findByCustomerId.mockResolvedValue(ok(null))

    const res = await svc().handleWebhookEvent({ rawBody: "{}", signature: "ok" })

    expect(res.ok && res.value.handled).toBe(false)
    expect(repo.upsertByUser).not.toHaveBeenCalled()
  })
})
