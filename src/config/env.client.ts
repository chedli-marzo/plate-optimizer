import { z } from "zod"

/**
 * Client-exposed environment variables (`NEXT_PUBLIC_*`).
 *
 * Safe to import from Client Components — contains no secrets. Each var is
 * referenced via its full `process.env.NEXT_PUBLIC_…` literal so Next.js can inline
 * it at build time. Validated at module load; a missing/invalid value throws.
 *
 * No `server-only` guard here — this module is intentionally isomorphic.
 */
const clientSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.url(),
})

const parsed = clientSchema.safeParse({
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
})

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("\n")
  throw new Error(`Invalid client environment variables:\n${details}`)
}

export const clientEnv = Object.freeze(parsed.data)

export type ClientEnv = typeof clientEnv
