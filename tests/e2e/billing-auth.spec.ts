import { expect, test } from "@playwright/test"

/**
 * Billing webhook wiring e2e (FT-100). Runs against a production build.
 *
 * Scope — the **unauthenticated webhook leg**: `POST /api/webhooks/stripe` carries no session; its only
 * gate is the `stripe-signature` header verified against the signing secret. A request with **no
 * signature** must be a JSON **400** (rejected before any processing) — never a 200, never a redirect,
 * never a 500. A forged signature is also rejected (the verify fails against the secret). This proves
 * the endpoint refuses untrusted payloads without needing real Stripe events or seeded data.
 */

test("POST /api/webhooks/stripe with no signature is a JSON 400", async ({ request }) => {
  const res = await request.post("/api/webhooks/stripe", {
    data: JSON.stringify({ id: "evt_test" }),
    headers: { "content-type": "application/json" },
  })

  expect(res.status()).toBe(400)
  expect(res.headers()["content-type"]).toContain("application/json")
  expect(res.headers()["location"]).toBeUndefined() // not a redirect
  expect(await res.json()).toEqual({ error: "INVALID_SIGNATURE" })
})

test("POST /api/webhooks/stripe with a forged signature is rejected (400, never 200)", async ({
  request,
}) => {
  const res = await request.post("/api/webhooks/stripe", {
    data: JSON.stringify({ id: "evt_test" }),
    headers: { "content-type": "application/json", "stripe-signature": "t=1,v1=deadbeef" },
  })

  expect(res.status()).toBe(400)
  expect(res.status()).not.toBe(200)
})
