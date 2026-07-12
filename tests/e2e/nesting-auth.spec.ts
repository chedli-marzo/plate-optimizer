import { expect, test } from "@playwright/test"

/**
 * Nesting API auth-wiring e2e (FT-060 · R6). Runs against a production build.
 *
 * Scope — the **unauthenticated API leg only**: `POST /api/nesting` (run) and `GET /api/nesting/[id]`
 * (poll) with no session must return a **JSON 401, never a redirect** (`getServerSession` →
 * `unauthorized()`, R4) — the contract a redirect would break for a programmatic client. This is an
 * **API contract**, so it uses the `request` fixture to assert the route's raw status/headers/body
 * directly, independent of browser navigation. The 401 short-circuits before any service/DB call, so no
 * seeded data is needed (the `*-auth.spec.ts` precedent).
 *
 * The **UI leg** (the trigger lives on `/dashboard/projects/[projectId]`, behind the `(dashboard)`
 * guard) is already covered by `projects-auth.spec.ts` — not duplicated here. The authenticated
 * run/poll lifecycle is proven at the handler/action/service/component layers (`route.test.ts`,
 * `[id]/route.test.ts`, `nesting-actions.test.ts`, `nesting.service.test.ts`, the component tests).
 * Real-Postgres integration stays deferred (no harness — the FT-040/050 precedent).
 */

const A_CUID = "clh1234567890abcdefghijkl"

test("unauthenticated POST /api/nesting is a JSON 401 (never a redirect)", async ({ request }) => {
  const res = await request.post("/api/nesting", { data: { projectId: A_CUID } })

  expect(res.status()).toBe(401)
  expect(res.headers()["content-type"]).toContain("application/json") // JSON, not an HTML error page
  expect(res.headers()["location"]).toBeUndefined() // and not a redirect
  expect(await res.json()).toEqual({ error: "UNAUTHORIZED" })
})

test("unauthenticated GET /api/nesting/[id] is a JSON 401", async ({ request }) => {
  const res = await request.get(`/api/nesting/${A_CUID}`)

  expect(res.status()).toBe(401)
  expect(res.headers()["content-type"]).toContain("application/json")
  expect(res.headers()["location"]).toBeUndefined()
  expect(await res.json()).toEqual({ error: "UNAUTHORIZED" })
})
