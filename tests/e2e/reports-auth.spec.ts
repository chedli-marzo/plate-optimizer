import { expect, test } from "@playwright/test"

/**
 * Report API auth-wiring e2e (FT-080 · R4). Runs against a production build.
 *
 * Scope — the **unauthenticated API leg only**: `GET /api/reports/[jobId]` with no session must return a
 * **JSON 401, never a redirect** and never a PDF (`getServerSession` → `unauthorized()`, R2) — the
 * contract a redirect/download would break for a programmatic client. Uses the `request` fixture to
 * assert the route's raw status/headers/body directly. The 401 short-circuits before any service/DB/render
 * call, so no seeded data is needed (the `*-auth.spec.ts` precedent).
 *
 * The **UI leg** (the download link on `/dashboard/projects/[projectId]`, behind the `(dashboard)` guard)
 * is covered by `projects-auth.spec.ts` — not duplicated. The **authenticated** generate/stream path is
 * proven at the service/handler/page layers (`report.service.test.ts`, `route.test.ts`, `page.test.tsx`).
 * Real-Postgres integration stays deferred (no harness — the FT-040/050/060/070 precedent).
 */

const A_CUID = "clh1234567890abcdefghijkl"

test("unauthenticated GET /api/reports/[id] is a JSON 401 (never a redirect or a PDF)", async ({
  request,
}) => {
  const res = await request.get(`/api/reports/${A_CUID}`)

  expect(res.status()).toBe(401)
  expect(res.headers()["content-type"]).toContain("application/json") // JSON, not application/pdf or HTML
  expect(res.headers()["location"]).toBeUndefined() // and not a redirect
  expect(await res.json()).toEqual({ error: "UNAUTHORIZED" })
})
