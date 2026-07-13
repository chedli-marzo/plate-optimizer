import { expect, test } from "@playwright/test"

/**
 * FT-110 marketing e2e. The public site is reachable with no auth: the landing page renders its hero +
 * primary CTA, the nav routes to the dedicated pages, and "Start" points at sign-up. Complements the
 * `*-auth` specs, which assert the dashboard/API stay guarded.
 */

test("landing page loads for anonymous visitors", async ({ page }) => {
  const response = await page.goto("/")
  expect(response?.status()).toBe(200)
  await expect(page).toHaveTitle(/DXF Nesting Software/i)
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
})

test("primary hero CTA links to sign-up", async ({ page }) => {
  await page.goto("/")
  const main = page.getByRole("main")
  const startLink = main.getByRole("link", { name: /start nesting for free/i })
  await expect(startLink.first()).toHaveAttribute("href", "/register")
})

test("marketing sub-pages resolve without auth", async ({ page }) => {
  for (const path of ["/pricing", "/faq", "/blog", "/sample-report"]) {
    const response = await page.goto(path)
    expect(response?.status(), `${path} should be public`).toBe(200)
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  }
})

test("footer legal links are not dead anchors", async ({ page }) => {
  await page.goto("/")
  const deadLinks = page.locator('footer a[href="#"]')
  await expect(deadLinks).toHaveCount(0)
})
