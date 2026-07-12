import "server-only"

import { betterAuth } from "better-auth"
import { prismaAdapter } from "better-auth/adapters/prisma"

import { env } from "@/config/env"
import { isProduction } from "@/config/env.client"
import { normalizeEmail } from "@/modules/auth/validators"
import { prisma } from "@/server/db"
import { emailService } from "@/server/email"
import { logger } from "@/server/observability/logger"

// Password policy (Security Model) — mirrored client-side by the shared validators.
const MIN_PASSWORD_LENGTH = 12
const MAX_PASSWORD_LENGTH = 128

const SESSION_EXPIRES_IN = 60 * 60 * 24 * 7 // 7 days
const SESSION_UPDATE_AGE = 60 * 60 * 24 // ~1 day — rolling refresh on activity

/**
 * Better Auth server instance (FT-010, ADR-006) — Node/server only.
 *
 * R2: DB-backed sessions, secure cookies, trusted origins.
 * R4: verification + reset email via `EmailService`; email verification **required**.
 * Rate limiting is R10.
 *
 * **Hooks are orchestration only** — they call `EmailService` and audit-log, nothing
 * more. A failed send is **logged and swallowed** (non-fatal): registration still
 * creates the user; the missing email is recoverable via resend (R7). Never log tokens,
 * URLs, or addresses (Security Model).
 *
 * The Prisma client comes from the `@/server/db` barrel (never the raw
 * `@/server/db/prisma` singleton path — ESLint-enforced). `server-only` keeps this out
 * of any client bundle.
 */
/**
 * Origins Better Auth accepts for CSRF / origin checks. Always the configured `BETTER_AUTH_URL`; on
 * Vercel we additionally trust the deployment's OWN Vercel-issued URLs — the production alias, the
 * stable per-branch alias, and the current per-deploy URL — so auth works on every preview build
 * without hardcoding random deploy hashes. These come from Vercel System Environment Variables, so it
 * is real, first-party origins only — never a `*.vercel.app` wildcard. Deduped; hostnames without a
 * scheme are promoted to `https://`.
 */
const trustedOrigins = Array.from(
  new Set(
    [env.BETTER_AUTH_URL, env.VERCEL_PROJECT_PRODUCTION_URL, env.VERCEL_BRANCH_URL, env.VERCEL_URL]
      .filter((host): host is string => Boolean(host))
      .map((host) => (host.startsWith("http") ? host : `https://${host}`)),
  ),
)

export const auth = betterAuth({
  appName: "plate-optimizer", // namespaces the session cookie — avoids cross-app collisions
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    maxPasswordLength: MAX_PASSWORD_LENGTH,
    // Security (R6, verified in R11): a password reset must invalidate every existing
    // session, so a stolen/active session can't outlive the reset that was meant to lock
    // the attacker out. Better Auth only does this when the flag is set — the R11
    // integration pass caught that it was missing and pinned it with a regression test.
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      const result = await emailService.sendPasswordResetEmail({ to: user.email, url })
      if (!result.ok) {
        logger.error("password reset email failed", {
          event: "password_reset_email_failed",
          userId: user.id,
        })
        return
      }
      logger.info("password reset requested", {
        event: "password_reset_requested",
        userId: user.id,
      })
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    // Verification ≠ authentication — the user signs in themselves afterward (R7).
    autoSignInAfterVerification: false,
    sendVerificationEmail: async ({ user, url }) => {
      const result = await emailService.sendVerificationEmail({ to: user.email, url })
      if (!result.ok) {
        logger.error("verification email failed", {
          event: "verification_email_failed",
          userId: user.id,
        })
        return
      }
      logger.info("verification email sent", {
        event: "verification_email_sent",
        userId: user.id,
      })
    },
  },
  user: {
    changeEmail: {
      // R9: allow email changes. For a **verified** current email, Better Auth does not switch
      // the stored address immediately — it emails a verification link to the **new** address via
      // the existing `emailVerification.sendVerificationEmail` hook (R4); the old email stays
      // authoritative until that link is consumed. The action additionally notifies the old
      // address (see settings/actions.ts) as a security heads-up.
      enabled: true,
    },
  },
  session: {
    expiresIn: SESSION_EXPIRES_IN,
    updateAge: SESSION_UPDATE_AGE,
  },
  rateLimit: {
    // R10: brute-force / abuse protection on the `/api/auth/*` HTTP routes.
    // - `enabled: true` overrides Better Auth's production-only default so preview
    //   deploys are protected and the R11 rejection test is exercisable.
    // - `storage: "database"` shares counters across serverless instances (the default
    //   in-memory store is per-lambda and never trips on Vercel). Backed by the
    //   `RateLimit` model (auth.prisma). Redis (`secondary-storage`) is the upgrade path.
    // We rely on Better Auth's built-in special rules (stricter limits on sign-in /
    // sign-up / change-password / change-email / forget-password / verification resend);
    // no `customRules` until we need to diverge.
    //
    // NOTE (gap): this limiter is HTTP middleware on the auth route handler. R9's
    // change-password / change-email go through Server Actions calling `auth.api.*`
    // in-process, so they bypass it — accepted for the MVP (authenticated surface, the
    // user's own password). See R10-rate-limiting.md.
    enabled: true,
    storage: "database",
  },
  advanced: {
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: "lax",
      // `Secure` breaks cookies over http://localhost — only enforce it in production.
      secure: isProduction,
    },
  },
  // Protocol-qualified origins for CSRF/origin checks — see `trustedOrigins` above.
  trustedOrigins,
  databaseHooks: {
    user: {
      create: {
        // Server-side email normalization (Security Model) — the authoritative pass, since
        // a raw API call bypasses client-side normalization. Same helper as the validators.
        before: async (user) => ({
          data: { ...user, email: normalizeEmail(user.email) },
        }),
      },
    },
  },
})
