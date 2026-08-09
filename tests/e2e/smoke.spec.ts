import { expect, test } from "@playwright/test"

/**
 * FT-000 smoke suite (R9). Runs against a production build.
 *
 * Note: interactive theme/locale switching is NOT covered here — those controls only
 * live on the dev-only `/dev` gallery (404 in production). We assert the provider
 * *defaults* instead (`<html lang>` + dark-first class). Interactive theme/locale e2e
 * is deferred to the feature that puts those controls on a real page (FT-020).
 */
test("home route boots", async ({ page }) => {
  await page.goto("/")
  // FT-110: "/" is now the marketing landing page, whose <title> is the SEO headline
  // (absolute, no brand suffix). See tests/e2e/marketing.spec.ts for fuller coverage.
  await expect(page).toHaveTitle(/DXF Nesting Software/i)
})

test("providers wired: html has default locale and dark-first theme", async ({ page }) => {
  await page.goto("/")
  const html = page.locator("html")
  await expect(html).toHaveAttribute("lang", "en")
  await expect(html).toHaveClass(/dark/)
})

test("unknown route renders the custom not-found page", async ({ page }) => {
  const response = await page.goto("/this-route-does-not-exist")
  expect(response?.status()).toBe(404)
  await expect(page.getByText(/page not found/i)).toBeVisible()
})

test("health endpoint returns an x-request-id header", async ({ request }) => {
  const response = await request.get("/api/health")
  expect(response.headers()["x-request-id"]).toBeTruthy()
})
