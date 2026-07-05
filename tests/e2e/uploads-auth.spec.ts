import { expect, test } from "@playwright/test"

/**
 * Uploads API auth-wiring e2e (FT-030 · R7). Runs against a production build.
 *
 * Scope — the **unauthenticated API leg only**: `POST`/`GET /api/uploads` with no session must
 * return a **JSON 401, never a redirect** (`getServerSession` → `unauthorized()`, R5) — the contract
 * a redirect would break for a programmatic client. This is an **API contract**, so it uses the
 * `request` fixture to assert the route's raw status/headers/body directly, independent of browser
 * navigation.
 *
 * The **UI leg** (the upload dropzone lives on `/dashboard/projects/[projectId]`, behind the
 * `(dashboard)` guard) is already covered by `projects-auth.spec.ts` — not duplicated here. The
 * authenticated lifecycle is proven at the handler/action/service layers (`route.test.ts`,
 * `upload-actions.test.ts`, `upload.service.test.ts`).
 */

const A_CUID = "clh1234567890abcdefghijkl"

test("unauthenticated POST /api/uploads is a JSON 401 (never a redirect)", async ({ request }) => {
  const res = await request.post("/api/uploads", { multipart: { projectId: A_CUID } })

  expect(res.status()).toBe(401)
  expect(res.headers()["content-type"]).toContain("application/json") // JSON, not an HTML error page
  expect(res.headers()["location"]).toBeUndefined() // and not a redirect
  expect(await res.json()).toEqual({ error: "UNAUTHORIZED" })
})

test("unauthenticated GET /api/uploads is a JSON 401", async ({ request }) => {
  const res = await request.get(`/api/uploads?projectId=${A_CUID}`)

  expect(res.status()).toBe(401)
  expect(res.headers()["content-type"]).toContain("application/json")
  expect(res.headers()["location"]).toBeUndefined()
  expect(await res.json()).toEqual({ error: "UNAUTHORIZED" })
})
