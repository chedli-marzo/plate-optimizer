import { defineConfig, globalIgnores } from "eslint/config"
import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"
import eslintConfigPrettier from "eslint-config-prettier"

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Prisma-generated client (regenerated on install; never hand-edited)
    "src/generated/**",
  ]),
  // Forbid raw process.env — env must go through the validated config (R3).
  // Forbid raw console.* — logging must go through the `logger` seam (R6; R8 impl).
  {
    rules: {
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message:
            "Import the typed `env` from @/config/env (server) or `clientEnv` from @/config/env.client instead of process.env.",
        },
      ],
      "no-console": "error",
    },
  },
  // The env config is the single source of truth — it is allowed to read process.env.
  // prisma.config.ts runs in the Prisma CLI (outside Next), so it must read it directly too.
  {
    files: ["src/config/env.ts", "src/config/env.client.ts", "prisma.config.ts"],
    rules: { "no-restricted-properties": "off" },
  },
  // The logger seam is the single wrapper over console — it is allowed to use it.
  {
    files: ["src/lib/logger.ts"],
    rules: { "no-console": "off" },
  },
  // 2. ALWAYS APPEND THIS LAST: It turns off all rules that might conflict with Prettier
  eslintConfigPrettier,
])

export default eslintConfig
