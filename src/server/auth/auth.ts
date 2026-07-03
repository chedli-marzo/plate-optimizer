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
