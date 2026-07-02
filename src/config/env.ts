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
  // Required — Neon pooled connection string, runtime (ADR-005). Migrations use
  // DIRECT_URL (unpooled), which is a Prisma-CLI-only var — see prisma.config.ts.
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  // Better Auth (FT-010) — required from FT-010 onward.
  BETTER_AUTH_SECRET: z.string().min(1, "BETTER_AUTH_SECRET is required"),
  BETTER_AUTH_URL: z.url(),
  // Resend transactional email (FT-010 · R4) — required from R4 onward.
  RESEND_API_KEY: z.string().min(1, "RESEND_API_KEY is required"),
  EMAIL_FROM: z.email(),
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
