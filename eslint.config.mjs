import { defineConfig, globalIgnores } from "eslint/config"
import nextVitals from "eslint-config-next/core-web-vitals"
import nextTs from "eslint-config-next/typescript"
import eslintConfigPrettier from "eslint-config-prettier"
import boundaries from "eslint-plugin-boundaries"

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
  // Forbid importing Prisma outside server/db — DB access is confined there (ADR-012).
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
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/generated/prisma", "@/generated/prisma/*"],
              message:
                "Do not import the Prisma client directly. Access the database through server/db + repositories (ADR-012).",
            },
            {
              group: ["@/server/db/prisma", "**/server/db/prisma"],
              message:
                "Do not import the Prisma singleton directly. Use a repository/service or a server/db helper (ADR-012).",
            },
          ],
        },
      ],
    },
  },
  // The env config is the single source of truth — it is allowed to read process.env.
  // prisma.config.ts runs in the Prisma CLI (outside Next), so it must read it directly too.
  {
    files: [
      "src/config/env.ts",
      "src/config/env.client.ts",
      "prisma.config.ts",
      // Playwright config toggles the web server on process.env.CI (outside Next).
      "playwright.config.ts",
    ],
    rules: { "no-restricted-properties": "off" },
  },
  // The logger seam is the single wrapper over console — it is allowed to use it.
  {
    files: ["src/lib/logger.ts"],
    rules: { "no-console": "off" },
  },
  // server/db is the ONLY place allowed to import the Prisma client/singleton.
  {
    files: ["src/server/db/**"],
    rules: { "no-restricted-imports": "off" },
  },
  // Layer boundaries (ADR-012). Element types are matched top-to-bottom, so the more
  // specific module sub-layers (repositories/services) must precede the generic
  // `module`. Rules activate as feature modules land; no current file violates them.
  {
    plugins: { boundaries },
    settings: {
      "boundaries/include": ["src/**/*"],
      "boundaries/elements": [
        { type: "app", pattern: "src/app/**" },
        { type: "server-db", pattern: "src/server/db/**" },
        { type: "server-facade", pattern: "src/server/data-service/**" },
        {
          type: "repository",
          pattern: "src/modules/*/repositories/**",
          capture: ["module"],
        },
        {
          type: "service",
          pattern: "src/modules/*/services/**",
          capture: ["module"],
        },
        { type: "module", pattern: "src/modules/*/**", capture: ["module"] },
        { type: "shared", pattern: "src/shared/**" },
        { type: "lib", pattern: "src/lib/**" },
        { type: "config", pattern: "src/config/**" },
      ],
    },
    rules: {
      "boundaries/dependencies": [
        "error",
        {
          default: "allow",
          rules: [
            {
              from: { type: "app" },
              disallow: { to: { type: "repository" } },
              message:
                "Routes/Server Actions must call a feature service, not a repository directly (ADR-012).",
            },
            {
              from: { type: "repository" },
              disallow: { to: { type: ["service", "app", "server-facade"] } },
              message:
                "Repositories are dumb data access — they must not import services or higher layers (ADR-012).",
            },
            {
              from: { type: "shared" },
              disallow: {
                to: {
                  type: ["app", "module", "service", "repository", "server-db", "server-facade"],
                },
              },
              message:
                "shared/ holds no business logic and must not depend on app/domain/server layers.",
            },
            {
              from: { type: ["module", "service", "repository"] },
              disallow: {
                to: [
                  { type: "module", captured: { module: "!{{from.captured.module}}" } },
                  { type: "service", captured: { module: "!{{from.captured.module}}" } },
                  {
                    type: "repository",
                    captured: { module: "!{{from.captured.module}}" },
                  },
                ],
              },
              message:
                "Cross-module imports are not allowed; go through a shared interface or the data-service facade (ADR-012).",
            },
          ],
        },
      ],
    },
  },
  // 2. ALWAYS APPEND THIS LAST: It turns off all rules that might conflict with Prettier
  eslintConfigPrettier,
])

export default eslintConfig
