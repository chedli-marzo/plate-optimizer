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
// FT-030 · R2 — object-storage config. The four R2_* vars are optional at the schema level
// and required by the `superRefine` below only when STORAGE_DRIVER=r2, so dev/test/CI boot
// with no cloud credentials.
const R2_VARS = ["R2_ENDPOINT", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"] as const

const serverSchema = z
  .object({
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
    // Object storage (FT-030 · R2). Default `fs` so local dev/test needs no bucket.
    STORAGE_DRIVER: z.enum(["r2", "fs"]).default("fs"),
    LOCAL_STORAGE_DIR: z.string().default(".storage/objects"),
    R2_ENDPOINT: z.url().optional(),
    R2_ACCESS_KEY_ID: z.string().optional(),
    R2_SECRET_ACCESS_KEY: z.string().optional(),
    R2_BUCKET: z.string().optional(),
    // Upload limits (FT-030 · R3) — configurable per deploy, not magic values. Coerced from
    // the string env; defaults 25 MB / 20 files. Wired into the upload validators at the call
    // site (R4), never read inside the pure validator module.
    MAX_UPLOAD_BYTES: z.coerce.number().int().positive().default(26_214_400),
    MAX_UPLOAD_FILES: z.coerce.number().int().positive().default(20),
  })
  .superRefine((val, ctx) => {
    if (val.STORAGE_DRIVER !== "r2") return
    for (const key of R2_VARS) {
      if (!val[key]) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `${key} is required when STORAGE_DRIVER=r2`,
        })
      }
    }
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
