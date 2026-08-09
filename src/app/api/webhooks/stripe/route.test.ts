import { beforeEach, describe, expect, it, vi } from "vitest"

import { billingService } from "@/server/di"
import { err, ok } from "@/server/result"

import { POST } from "./route"

/**
 * Handler-level tests for `POST /api/webhooks/stripe` (FT-100). Transport only: require a signature
 * header, read the raw body, delegate to `billingService.handleWebhookEvent`, map the `Result`. The
 * service (and thus signature verification) is mocked. No session is involved — the signature is the
 * auth.
 */
vi.mock("@/server/di", () => ({ billingService: { handleWebhookEvent: vi.fn() } }))
vi.mock("@/server/observability/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

const handle = vi.mocked(billingService.handleWebhookEvent)

const post = (opts: { signature?: string; body?: string } = {}) =>
  new Request("http://localhost/api/webhooks/stripe", {
    method: "POST",
    headers: opts.signature ? { "stripe-signature": opts.signature } : {},
    body: opts.body ?? "{}",
  })

beforeEach(() => {
  vi.clearAllMocks()
})

describe("POST /api/webhooks/stripe", () => {
  it("rejects a request with no signature header (400) before calling the service", async () => {
    const res = await POST(post({}))
    expect(res.status).toBe(400)
    expect(handle).not.toHaveBeenCalled()
  })

  it("returns 400 when the service reports an invalid signature", async () => {
    handle.mockResolvedValue(err({ code: "INVALID_SIGNATURE" }))
    const res = await POST(post({ signature: "bad" }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: "INVALID_SIGNATURE" })
  })

  it("acks 200 on a handled event and passes the raw body + signature through", async () => {
    handle.mockResolvedValue(ok({ handled: true }))
    const res = await POST(post({ signature: "whsig", body: '{"id":"evt_1"}' }))
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ received: true })
    expect(handle).toHaveBeenCalledWith({ rawBody: '{"id":"evt_1"}', signature: "whsig" })
  })
})
