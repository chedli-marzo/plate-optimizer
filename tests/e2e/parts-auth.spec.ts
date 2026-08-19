import { expect, test } from "@playwright/test"

/**
 * Parts API auth-wiring e2e (FT-040 · R7). Runs against a production build.
 *
 * Scope — the **unauthenticated API leg only**: `POST /api/parts/parse` and `GET /api/parts` with no
 * session must return a **JSON 401, never a redirect** (`getServerSession` → `unauthorized()`, R5) —
 * the contract a redirect would break for a programmatic client. Uses the `request` fixture to assert
 * the route's raw status/headers/body directly, independent of browser navigation.
 *
 * The **UI leg** (the review surface lives on `/dashboard/projects/[projectId]`, behind the
 * `(dashboard)` guard) is already covered by `projects-auth.spec.ts` — not duplicated here. The
 * authenticated review lifecycle is proven at the component/handler/action/service layers
 * (`file-review-panel`/`page.test.tsx`, `route.test.ts`, `parts-actions.test.ts`, `parse.service.test.ts`).
 */

const A_CUID = "clh1234567890abcdefghijkl"

test("unauthenticated POST /api/parts/parse is a JSON 401 (never a redirect)", async ({
  request,
}) => {
  const res = await request.post("/api/parts/parse", { data: { fileId: A_CUID } })

  expect(res.status()).toBe(401)
  expect(res.headers()["content-type"]).toContain("application/json") // JSON, not an HTML error page
  expect(res.headers()["location"]).toBeUndefined() // and not a redirect
  expect(await res.json()).toEqual({ error: "UNAUTHORIZED" })
})

test("unauthenticated GET /api/parts is a JSON 401", async ({ request }) => {
  const res = await request.get(`/api/parts?fileId=${A_CUID}`)

  expect(res.status()).toBe(401)
  expect(res.headers()["content-type"]).toContain("application/json")
  expect(res.headers()["location"]).toBeUndefined()
  expect(await res.json()).toEqual({ error: "UNAUTHORIZED" })
})
