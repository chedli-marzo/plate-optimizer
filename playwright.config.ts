import { defineConfig } from "@playwright/test"

/**
 * Playwright e2e (FT-000 · R9). Runs against a production build so routing, `proxy.ts`,
 * and JSON logging are all live.
 *
 * In CI, `pnpm build` runs as a separate step before this (so a build failure reports
 * as a build error, not a Playwright "server didn't start" timeout) and the web server
 * is just `pnpm start`. Locally, build + start for convenience.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  fullyParallel: true,
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
  },
  webServer: {
    command: process.env.CI ? "pnpm start" : "pnpm build && pnpm start",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
