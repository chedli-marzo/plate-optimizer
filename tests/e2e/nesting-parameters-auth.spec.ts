import { expect, test } from "@playwright/test"

/**
 * Nesting-parameters API auth-wiring e2e (FT-050 · R5). Runs against a production build.
 *
 * Scope — the **unauthenticated API leg only**: `GET`/`PUT /api/nesting-parameters` with no session
 * must return a **JSON 401, never a redirect** (`getServerSession` → `unauthorized()`, R3) — the
 * contract a redirect would break for a programmatic client. This is an **API contract**, so it uses
 * the `request` fixture to assert the route's raw status/headers/body directly, independent of browser
 * navigation.
 *
 * The **UI leg** (the form lives on `/dashboard/projects/[projectId]`, behind the `(dashboard)` guard)
 * is already covered by `projects-auth.spec.ts` — not duplicated here. The authenticated lifecycle
 * (get-or-defaults, save, re-load) is proven at the handler/action/service/component layers
 * (`route.test.ts`, `nesting-parameters-actions.test.ts`, `nesting-parameters.service.test.ts`,
 * `nesting-parameters-form.test.tsx`).
 */

const A_CUID = "clh1234567890abcdefghijkl"

test("unauthenticated GET /api/nesting-parameters is a JSON 401 (never a redirect)", async ({
  request,
}) => {
  const res = await request.get(`/api/nesting-parameters?projectId=${A_CUID}`)

  expect(res.status()).toBe(401)
  expect(res.headers()["content-type"]).toContain("application/json") // JSON, not an HTML error page
  expect(res.headers()["location"]).toBeUndefined() // and not a redirect
  expect(await res.json()).toEqual({ error: "UNAUTHORIZED" })
})

test("unauthenticated PUT /api/nesting-parameters is a JSON 401", async ({ request }) => {
  const res = await request.put("/api/nesting-parameters", { data: { projectId: A_CUID } })

  expect(res.status()).toBe(401)
  expect(res.headers()["content-type"]).toContain("application/json")
  expect(res.headers()["location"]).toBeUndefined()
  expect(await res.json()).toEqual({ error: "UNAUTHORIZED" })
})
