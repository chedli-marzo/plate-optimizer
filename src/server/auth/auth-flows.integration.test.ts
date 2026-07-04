import { describe, expect, it } from "vitest"

import { type TestAuth, createTestAuth } from "../../../tests/support/auth-test-instance"

/**
 * Auth-flow integration suite (FT-010 · R11 · C2).
 *
 * Runs the real Better Auth flows against an in-memory instance (see
 * `tests/support/auth-test-instance.ts`) — no external infra. Assertions are **behavioral**:
 * we check whether a session still authenticates, never that a particular DB row exists, so
 * an internal Better Auth refactor (e.g. `DELETE` → `revoked` flag) won't break the suite.
 *
 * Consolidates the deferred checks: R6 (reset invalidates sessions), R9 (password change
 * invalidates other sessions), R10 (rate-limit rejection).
 */

const EMAIL = "ada@example.com"
const PASSWORD = "correct-horse-battery"
const HTTP_UNAUTHORIZED = 401
const HTTP_FORBIDDEN = 403
const HTTP_TOO_MANY_REQUESTS = 429

/** The `set-cookie` from a sign-in/change response, as a request header for the next call. */
function sessionHeaders(response: Response): Headers {
  const setCookie = response.headers.get("set-cookie")
  if (!setCookie) throw new Error("expected a Set-Cookie on the auth response")
  return new Headers({ cookie: setCookie.split(";")[0]! })
}

async function isAuthenticated(auth: TestAuth["auth"], headers: Headers): Promise<boolean> {
  const session = await auth.api.getSession({ headers })
  return session != null
}

/** Register + verify so the account can sign in (verification is required). */
async function registerVerified(
  { auth, mailbox }: TestAuth,
  email = EMAIL,
  password = PASSWORD,
): Promise<void> {
  await auth.api.signUpEmail({ body: { email, password, name: "Ada" } })
  const mail = mailbox.getLatestVerification(email)
  expect(mail, "a verification email should have been captured on sign-up").toBeDefined()
  await auth.api.verifyEmail({ query: { token: mail!.token } })
}

describe("sign-up / sign-in", () => {
  it("lets a verified user sign in", async () => {
    const instance = createTestAuth()
    await registerVerified(instance)

    const response = await instance.auth.api.signInEmail({
      body: { email: EMAIL, password: PASSWORD },
      asResponse: true,
    })

    expect(response.status).toBe(200)
    expect(await isAuthenticated(instance.auth, sessionHeaders(response))).toBe(true)
  })

  it("blocks sign-in for an unverified account", async () => {
    const { auth } = createTestAuth()
    await auth.api.signUpEmail({ body: { email: EMAIL, password: PASSWORD, name: "Ada" } })

    const response = await auth.api.signInEmail({
      body: { email: EMAIL, password: PASSWORD },
      asResponse: true,
    })

    expect(response.status).toBe(HTTP_FORBIDDEN)
  })

  it("rejects a wrong password (non-enumerating: same status as an unknown email)", async () => {
    const instance = createTestAuth()
    await registerVerified(instance)

    const wrongPassword = await instance.auth.api.signInEmail({
      body: { email: EMAIL, password: "wrong-password-000" },
      asResponse: true,
    })
    const unknownEmail = await instance.auth.api.signInEmail({
      body: { email: "nobody@example.com", password: PASSWORD },
      asResponse: true,
    })

    expect(wrongPassword.status).toBe(HTTP_UNAUTHORIZED)
    expect(unknownEmail.status).toBe(HTTP_UNAUTHORIZED)
  })
})

describe("password reset", () => {
  it("invalidates existing sessions and lets the user sign in with the new password", async () => {
    const instance = createTestAuth()
    const { auth, mailbox } = instance
    await registerVerified(instance)

    // An active session that predates the reset.
    const signIn = await auth.api.signInEmail({
      body: { email: EMAIL, password: PASSWORD },
      asResponse: true,
    })
    const oldSession = sessionHeaders(signIn)
    expect(await isAuthenticated(auth, oldSession)).toBe(true)

    await auth.api.requestPasswordReset({ body: { email: EMAIL, redirectTo: "/reset-password" } })
    const resetMail = mailbox.getLatestReset(EMAIL)
    expect(resetMail, "a reset email should have been captured").toBeDefined()

    const newPassword = "brand-new-secret-1"
    await auth.api.resetPassword({ body: { newPassword, token: resetMail!.token } })

    // Security guarantee (R6): the pre-reset session must no longer authenticate.
    expect(await isAuthenticated(auth, oldSession)).toBe(false)

    const reSignIn = await auth.api.signInEmail({
      body: { email: EMAIL, password: newPassword },
      asResponse: true,
    })
    expect(reSignIn.status).toBe(200)
  })
})

describe("password change", () => {
  it("revokes other sessions while the changing session survives", async () => {
    const instance = createTestAuth()
    const { auth } = instance
    await registerVerified(instance)

    const first = sessionHeaders(
      await auth.api.signInEmail({ body: { email: EMAIL, password: PASSWORD }, asResponse: true }),
    )
    const secondSignIn = await auth.api.signInEmail({
      body: { email: EMAIL, password: PASSWORD },
      asResponse: true,
    })
    const second = sessionHeaders(secondSignIn)
    expect(await isAuthenticated(auth, first)).toBe(true)
    expect(await isAuthenticated(auth, second)).toBe(true)

    // Change the password from the *second* session, revoking the others.
    const changeResponse = await auth.api.changePassword({
      body: {
        currentPassword: PASSWORD,
        newPassword: "third-secret-value-9",
        revokeOtherSessions: true,
      },
      headers: second,
      asResponse: true,
    })
    // Better Auth rotates the acting session's cookie on change — follow it for "current".
    const currentSession = sessionHeaders(changeResponse)

    expect(await isAuthenticated(auth, first)).toBe(false) // other session revoked
    expect(await isAuthenticated(auth, currentSession)).toBe(true) // current survives
  })
})

describe("rate limiting", () => {
  it("returns 429 once the sign-in limit is exceeded", async () => {
    // Fully isolated: its own instance + memory storage, so a tripped counter can't leak.
    const instance = createTestAuth({ rateLimit: true })
    await registerVerified(instance)

    const statuses: number[] = []
    for (let attempt = 0; attempt < 8; attempt++) {
      const request = new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.7" },
        body: JSON.stringify({ email: EMAIL, password: "wrong-password-000" }),
      })
      // The limiter is HTTP middleware on the handler — `auth.api.*` calls bypass it, so
      // this drives the real route, not the in-process API.
      const response = await instance.auth.handler(request)
      statuses.push(response.status)
    }

    expect(statuses).toContain(HTTP_TOO_MANY_REQUESTS)
  })
})
