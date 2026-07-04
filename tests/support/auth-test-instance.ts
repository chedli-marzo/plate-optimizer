import { betterAuth } from "better-auth"

import { createMailbox } from "./mailbox"

/**
 * Test-only Better Auth instance for auth-flow integration tests (FT-010 · R11).
 *
 * It mirrors the app's config (`src/server/auth/auth.ts`) for the behavior under test —
 * `requireEmailVerification`, the password policy, `revokeSessionsOnPasswordReset`, the
 * email hooks — but with **no `database` option**, so Better Auth falls back to its
 * built-in in-memory adapter (`adapter-base.mjs`: no database → `@better-auth/memory-adapter`).
 * That runs the real sign-up / verify / reset / rate-limit code paths entirely in-process:
 * no Neon, no Docker, no `DIRECT_URL`.
 *
 * **Scope — behavior, not DB semantics.** A memory-backed instance is a configuration
 * production never runs, so tests assert only *observable behavior* (flows, returned
 * statuses, whether a session still authenticates). Postgres-specific guarantees
 * (transactions, cascade deletes, unique constraints, DB-backed rate-limit storage) are
 * Better Auth's + Postgres's to keep; verifying those needs a real test database and is a
 * documented, non-MVP upgrade (see R11-tests.md).
 *
 * Never imported by application code.
 */

// Mirrors the app policy (auth.ts). Kept local so the fixture has no `server-only` import.
const MIN_PASSWORD_LENGTH = 12
const MAX_PASSWORD_LENGTH = 128
const SESSION_EXPIRES_IN = 60 * 60 * 24 * 7
const SESSION_UPDATE_AGE = 60 * 60 * 24
const TEST_SECRET = "test-secret-not-real-for-integration-only"
const TEST_BASE_URL = "http://localhost:3000"

/**
 * Build a fresh instance (+ its own mailbox). Create one **per test** so in-memory state —
 * users, sessions, and especially a tripped rate-limit counter — never leaks between tests.
 *
 * @param options.rateLimit enable the request limiter (memory storage) for the 429 test.
 */
export function createTestAuth(options: { rateLimit?: boolean } = {}) {
  const mailbox = createMailbox()

  const auth = betterAuth({
    appName: "plate-optimizer-test",
    secret: TEST_SECRET,
    baseURL: TEST_BASE_URL,
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: MAX_PASSWORD_LENGTH,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url, token }) => {
        mailbox.capture({ kind: "reset", to: user.email, url, token })
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, url, token }) => {
        mailbox.capture({ kind: "verification", to: user.email, url, token })
      },
    },
    user: { changeEmail: { enabled: true } },
    session: { expiresIn: SESSION_EXPIRES_IN, updateAge: SESSION_UPDATE_AGE },
    ...(options.rateLimit ? { rateLimit: { enabled: true, storage: "memory" as const } } : {}),
  })

  return { auth, mailbox }
}

/** The concrete instance shape, inferred so the narrow option literals aren't widened to
 * `Auth<BetterAuthOptions>` (which the invariant `Auth<O>` would reject). */
export type TestAuth = ReturnType<typeof createTestAuth>
