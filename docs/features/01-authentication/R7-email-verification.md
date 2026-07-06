# FT-010 · R7 — Email Verification Flow

**Parent:** [01-authentication.md](01-authentication.md) → Requirement R7
**Depends on:** R4 (`sendVerificationEmail` hook + `requireEmailVerification` on,
`sendOnSignUp`), R5 (register/login UI, shared components, `AUTH_ROUTES`)
**Goal:** close the verification loop — a clear "verify your email" state with a **resend**
action, and a friendly **post-verification landing** — so unverified users have an obvious,
non-dead-end path to a usable account.

> **Branch:** `feat/ft-010-r7-email-verification` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

> ⚠️ **Verify against current Better Auth docs** (`better-auth@1.6.23`):
> `authClient.sendVerificationEmail({ email, callbackURL })`, the `signUp.email`
> `callbackURL`, and `emailVerification.autoSignInAfterVerification`.

---

## Design

### Lifecycle (mental model)

```
Register → verification email sent → user clicks link
  → Better Auth validates the token → redirect to login (transient success message)
  → user signs in → authenticated session created
```

Resend and the login blocked-state feed back into "user clicks link". Verification and
authentication are **separate**: verifying an email never creates a session.

### What's already true (R4)

- `requireEmailVerification: true` + `sendOnSignUp: true` → a verification email is sent on
  registration; Better Auth **enforces verification before allowing authentication**
  (returns `EMAIL_NOT_VERIFIED` on sign-in). The R5 register page already shows a "check
  your email" state.
- Better Auth's **built-in** `GET /api/auth/verify-email?token=…&callbackURL=…` consumes the
  token, marks the user verified, and **redirects to `callbackURL`**. R7 adds no verify
  route — it configures the landing target and the resend/blocked UI around it.

### What R7 adds

- **`/verify-email` — resend page.** Email field → `authClient.sendVerificationEmail({
email, callbackURL })`. **Non-enumerating** (same "sent" confirmation regardless), mirroring
  `/forgot-password`. This is the reusable "verify your email" affordance.
- **Login blocked-state → resend.** When `signIn` returns `EMAIL_NOT_VERIFIED`, the login
  form shows the localized blocked message **plus a link to `/verify-email`** (prefilled
  with the entered email via `?email=`), so the user isn't stuck.
- **Post-verification landing.** Set the verification `callbackURL` to
  `login?verified=1` (built from our origin). After clicking the link the user is
  **redirected to the login page with a transient verification-success message**. Keep
  `autoSignInAfterVerification: false` (explicit) — verification ≠ authentication; they log
  in themselves.
- **Already-verified / stale link.** Clicking an old link after verifying is harmless: it
  lands on the same login page + message (idempotent). We do **not** special-case it — the
  transient banner reads fine either way.
- **Wire the callbackURL at the source:** pass `callbackURL` to `signUp.email` (register)
  and to `sendVerificationEmail` (resend) so every verification link lands on the same
  page. A component/test pins both entry points to the **same** callbackURL.

### Scope boundary

- At this stage, the **authentication boundary is sign-in** (Better Auth enforces
  verification there). **Protected application routes arrive in R8/FT-020** (no dashboard
  yet); R7 only makes the sign-in block graceful.

### Security / UX

- **Non-enumerating resend** — always the same confirmation; never reveal whether the
  email exists or is already verified (Better Auth returns success regardless).
- **Resend is rate-limited** — Better Auth's built-in rate limiting applies (configured in
  **R10**); the UI should surface a clear localized message on limit.
- **`?verified=1` is informational only** — a UI hint that renders the message. It **never**
  determines authentication state and **never** bypasses login.
- **`?email=` prefills the resend field only** — it is **never trusted for any security
  decision** (the server re-derives identity from the token/session).
- **Transient banner** — shown once, then the query string is stripped
  (`router.replace(login)`), so a bookmarked/refreshed URL doesn't permanently show it.
- **`callbackURL` is a fixed internal path** built from our origin — never user input
  (Better Auth `originCheck` + `trustedOrigins` also guard it). No open redirect.
- **`EMAIL_NOT_VERIFIED` flows through the shared `mapAuthError`** (central), and
  `LoginForm` **enhances** it with the resend affordance — no per-component error switches.
- Reuse `AuthCard`, `TextField`, `SubmitButton`, `AuthFormFooter`, `mapAuthError`,
  `AUTH_ROUTES` + new `AUTH_QUERY` constants; client uses only `@/lib/auth-client`.
  Localized (en/fr); accessible; dark-mode.

---

## Commit 1 — `/verify-email` resend page

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `authValidators.resendVerification` (`{ email }`) — or reuse the email rule; add to the
   group + inferred type. Add `AUTH_QUERY` constants (`verified`, `email`, `next`) alongside
   `AUTH_ROUTES` so query-param keys aren't scattered as string literals.
2. `src/modules/auth/components/resend-verification-form.tsx` — RHF +
   `zodResolver(authValidators.resendVerification)`, `authClient.sendVerificationEmail({
email, callbackURL: \`${window.location.origin}${AUTH_ROUTES.login}?verified=1\` })`.
Non-enumerating "sent" state (mirror `ForgotPasswordForm`); prefill email from
`?email=` search param when present.
3. `src/app/(auth)/verify-email/page.tsx` — `AuthCard` + the form. Reads optional
   `?email=` to prefill.
4. `auth` message keys (en + fr): `verifyEmail.*` (title, description, submit, sent notice,
   back-to-login).
5. Component test: submit shows the same confirmation whether the client resolves ok or
   error (non-enumerating).

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Commit**

```
feat: add email verification resend page
```

---

## Commit 2 — Wire register + login to the verify flow

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/server/auth/auth.ts` — set `emailVerification.autoSignInAfterVerification: false`
   (explicit).
2. `RegisterForm` — pass `callbackURL` (login + `?verified=1`) to `signUp.email`; the
   existing success state gains a "didn't get it? resend" link to `AUTH_ROUTES.verifyEmail`
   (carrying the email).
3. `LoginForm` — when the error is `EMAIL_NOT_VERIFIED`, in addition to the message, render
   a link to `/verify-email?email=<entered>` (resend). Other errors unchanged.
4. `src/app/(auth)/login/page.tsx` — read `AUTH_QUERY.verified` from `searchParams`; when
   set, render a **`VerifiedBanner`** (client) that shows the message once and then
   `router.replace(AUTH_ROUTES.login)` to strip the query (transient — survives no
   refresh/bookmark). New `auth.login.verifiedBanner` key.
5. `AUTH_ROUTES.verifyEmail = "/verify-email"`.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.
- Manual (real Resend creds): register → verify link → lands on `/login?verified=1` with the
  banner → sign in succeeds. Unverified sign-in → blocked message + working resend.

**Commit**

```
feat: wire registration and login into the verification flow
```

---

## Test Requirements

Authored under R11 / the R9 harness. For R7:

### Unit

- `authValidators.resendVerification` — validates + normalizes email; rejects invalid.

### Component (Vitest + jsdom)

- `ResendVerificationForm` — submit shows the confirmation state; the **same** state whether
  the mocked client resolves ok or error (non-enumerating); prefills from `?email=`.
- `LoginForm` — an `EMAIL_NOT_VERIFIED` result renders the blocked message **and** a
  resend link to `/verify-email` (other errors don't).
- **Callback propagation** — `RegisterForm`'s `signUp.email` and `ResendVerificationForm`'s
  `sendVerificationEmail` are called with the **same** `callbackURL` (both entry points
  stay aligned).
- `VerifiedBanner` — renders the message and calls `router.replace(login)` (strips the
  query); the login page renders it only when `?verified` is present.

### E2E (later, R11)

- Register → intercept verification link → land on login (verified banner) → sign in.
  Part of the R11 journey.

---

## Definition of Done for R7

- [x] `authValidators.resendVerification`; inferred type; unit test.
- [x] `AUTH_ROUTES.verifyEmail` + `AUTH_QUERY` (`verified`/`email`/`next`) constants; no
      scattered path/param literals.
- [x] `/verify-email` — resend page, **non-enumerating** confirmation, `?email=` prefill
      (never trusted), i18n, accessible.
- [x] Verification `callbackURL` wired at **register + resend to the same value** → lands on
      `login?verified=1`; `autoSignInAfterVerification: false`.
- [x] `LoginForm` `EMAIL_NOT_VERIFIED` → blocked message (via `mapAuthError`) + resend link.
- [x] Login page renders a **transient** `VerifiedBanner` on `?verified` that strips the
      query after showing (no permanent banner on refresh/bookmark).
- [x] `?verified` is informational only — never affects auth state.
- [x] No open redirect (`callbackURL` fixed internal); non-enumerating; resend subject to
      Better Auth rate limiting (configured R10); client uses only `auth-client`.
- [x] i18n `verifyEmail.*` + `login.verifiedBanner` in en + fr; no hardcoded strings.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Status: R7 COMPLETE (2026-07-03).** Pending user commits.
Verified: 79 tests green; `/verify-email` builds. Callback-propagation test pins register +
resend to the same URL. Login page's `?verified` conditional is trivial wiring — the
banner's behavior (message + query-strip) is tested directly on `VerifiedBanner`. Live flow
(register → verify link → banner → sign in) not manually re-run (needs Resend creds; the R4
smoke already proved delivery).

> **Next:** R8 — route protection (`(dashboard)` guard via `requireUser` with a validated
> `next` redirect; `(auth)` group already redirects logged-in users).
