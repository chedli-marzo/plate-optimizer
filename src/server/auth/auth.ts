import "server-only"

import { betterAuth } from "better-auth"
import { prismaAdapter } from "better-auth/adapters/prisma"

import { env } from "@/config/env"
import { prisma } from "@/server/db"

/**
 * Better Auth server instance (FT-010, ADR-006) — Node/server only.
 *
 * R1 minimal config (email/password over the Prisma adapter) — enough to define the
 * schema and prove the wiring. **R2 expands it**: require email verification, session
 * & cookie config, verification/reset email hooks (Resend), and rate limiting.
 *
 * The Prisma client comes from the `@/server/db` barrel (never the raw
 * `@/server/db/prisma` singleton path — ESLint-enforced). `server-only` keeps this out
 * of any client bundle.
 */
export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: { enabled: true },
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
})
