import "server-only"

import { z } from "zod"

/**
 * Server-side environment variables.
 *
 * Validated once, at module load. A missing/invalid var throws here so the app
 * refuses to boot rather than failing deep inside a request. This module is the
 * ONLY place `process.env` is read on the server (enforced by ESLint — see R3).
 *
 * Guarded by `server-only`: importing it from a Client Component is a build error,
 * so secrets can never be bundled to the browser.
 *
 * Later features extend this schema with the vars they own (Stripe, Resend, R2, …).
 */
const serverSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  // Required — Neon connection string (ADR-005).
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  // Reserved for FT-010 (Better Auth); optional until then so FT-000 boots.
  BETTER_AUTH_SECRET: z.string().min(1).optional(),
  BETTER_AUTH_URL: z.url().optional(),
})

const parsed = serverSchema.safeParse(process.env)

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("\n")
  throw new Error(`Invalid server environment variables:\n${details}`)
}

export const env = Object.freeze(parsed.data)

export type Env = typeof env
