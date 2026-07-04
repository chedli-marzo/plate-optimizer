import { expect, test } from "@playwright/test"

/**
 * Projects dashboard auth-wiring e2e (FT-020 · R7 · C2). Runs against a production build.
 *
 * Scope — the **unauthenticated** routing leg only: the `(dashboard)` guard now covers the
 * new `/dashboard/projects` routes (list + nested `[projectId]`), redirecting to `/login`
 * with no seeded user, DB write, or `storageState`. The authenticated lifecycle (list /
 * create / rename / archive / restore / delete, ownership → 404, pagination) is proven at
 * the handler layer — see `route.test.ts`, `[id]/route.test.ts`, and `actions.test.ts`. Per
 * the R7 decision we do not build authenticated Playwright infra; if it is ever justified it
 * lives in siblings (`projects-lifecycle.spec.ts`, `projects-pagination.spec.ts`).
 */

test("unauthenticated /dashboard/projects redirects to /login", async ({ page }) => {
  await page.goto("/dashboard/projects")
  await expect(page).toHaveURL(/\/login(\?|$)/)
})

test("a nested project route also redirects to /login when unauthenticated", async ({ page }) => {
  // A well-formed cuid so the guard — not id validation — is what deflects the request.
  await page.goto("/dashboard/projects/clh1234567890abcdefghijkl")
  await expect(page).toHaveURL(/\/login(\?|$)/)
})
