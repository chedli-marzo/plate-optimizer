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
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
    },
  },
})
