import { expect, test } from "@playwright/test"

/**
 * Auth routing / redirect e2e (FT-010 · R11 · C3). Runs against a production build.
 *
 * Scope — the **unauthenticated** browser-and-routing legs, which need no seeded user, no
 * database writes, and no email: the `(dashboard)` guard redirecting to `/login` with a
 * preserved *internal* `next`, and the open-redirect defense (an external `next` never sends
 * the browser off-site). The authenticated legs (login → protected → logout, redirect away
 * from `(auth)` when signed in, post-login `next` landing) require a verified seeded user and
 * are covered at the integration/unit layer — see R11-tests.md (§ E2E scope) and
 * `safe-redirect.test.ts`.
 */

test("unauthenticated dashboard access redirects to /login, preserving an internal next", async ({
  page,
}) => {
  await page.goto("/dashboard")

  await expect(page).toHaveURL(/\/login(\?|$)/)
  const next = new URL(page.url()).searchParams.get("next")
  // If a next is carried, it must be an internal path — never an absolute/external URL.
  if (next !== null) {
    expect(next.startsWith("/") && !next.startsWith("//")).toBe(true)
  }
})

test("a nested protected route also redirects to /login when unauthenticated", async ({ page }) => {
  await page.goto("/dashboard/settings")
  await expect(page).toHaveURL(/\/login(\?|$)/)
})

test("an external next on /login does not send the browser off-site (open-redirect defense)", async ({
  page,
}) => {
  // A crafted external target must be ignored: an unauthenticated visitor stays on /login,
  // never navigated to the attacker's host. (The post-login sanitize-and-land is unit-tested
  // in safe-redirect.test.ts and re-validated by both route-group guards.)
  await page.goto("/login?next=https://evil.example.com")

  await expect(page).toHaveURL(/\/login/)
  expect(new URL(page.url()).host).not.toBe("evil.example.com") // never navigated off-site
  await expect(page.getByRole("button", { name: /sign in/i })).toBeVisible()
})
