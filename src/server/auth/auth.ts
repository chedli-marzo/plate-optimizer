import "server-only"

import { betterAuth } from "better-auth"
import { prismaAdapter } from "better-auth/adapters/prisma"

import { env } from "@/config/env"
import { isProduction } from "@/config/env.client"
import { prisma } from "@/server/db"

const SESSION_EXPIRES_IN = 60 * 60 * 24 * 7 // 7 days
const SESSION_UPDATE_AGE = 60 * 60 * 24 // ~1 day — rolling refresh on activity

/**
 * Better Auth server instance (FT-010, ADR-006) — Node/server only.
 *
 * R2 config: DB-backed sessions (7-day expiry, ~1-day rolling refresh), secure cookie
 * attributes, and trusted origins. **Verification email hooks + `requireEmailVerification`
 * land in R4** (need the Resend send path first); **rate limiting is R10**.
 *
 * The Prisma client comes from the `@/server/db` barrel (never the raw
 * `@/server/db/prisma` singleton path — ESLint-enforced). `server-only` keeps this out
 * of any client bundle.
 */
export const auth = betterAuth({
  appName: "plate-optimizer", // namespaces the session cookie — avoids cross-app collisions
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  emailAndPassword: {
    enabled: true,
    // requireEmailVerification: enabled in R4 when the Resend send hook exists —
    // turning it on now would lock users out (no verification email path yet).
  },
  session: {
    expiresIn: SESSION_EXPIRES_IN,
    updateAge: SESSION_UPDATE_AGE,
  },
  advanced: {
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: "lax",
      // `Secure` breaks cookies over http://localhost — only enforce it in production.
      secure: isProduction,
    },
  },
  // Protocol-qualified origin (z.url() guarantees it) for CSRF/origin checks.
  trustedOrigins: [env.BETTER_AUTH_URL],
})
