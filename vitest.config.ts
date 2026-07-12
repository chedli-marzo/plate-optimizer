import { fileURLToPath } from "node:url"

import { defineConfig } from "vitest/config"

/**
 * Vitest harness (FT-000 · R9).
 *
 * - `resolve.tsconfigPaths` resolves the `@/*` aliases from `tsconfig.json` natively
 *   (Vite/Vitest built-in), so tests import exactly like app code.
 * - `server-only` is aliased to an empty stub — the real package throws outside a
 *   React Server Component graph, which would break importing `src/server/**`.
 * - Default `node` environment; React component tests opt into jsdom per-file via
 *   `// @vitest-environment jsdom`.
 */
export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
    },
  },
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    // Baseline env so modules that validate `process.env` at import (env.ts,
    // env.client.ts) load under test. Individual tests override via `vi.stubEnv`.
    env: {
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      DATABASE_URL: "postgresql://test:test@localhost:5432/test",
      BETTER_AUTH_SECRET: "test-secret-not-real",
      BETTER_AUTH_URL: "http://localhost:3000",
      BREVO_API_KEY: "test-brevo-key-not-real",
      EMAIL_FROM: "no-reply@test.local",
    },
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
    },
  },
})
