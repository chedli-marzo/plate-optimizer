# FT-010 · R6 — Password Reset Flow

**Parent:** [01-authentication.md](01-authentication.md) → Requirement R6
**Depends on:** R4 (reset email via `EmailService` + `sendResetPassword` hook), R5 (auth
UI: shared components, validators, `mapAuthError`)
**Goal:** the forgotten-password journey — request a reset link, then set a new password
from that link — reusing the R5 UI/validator foundation, non-enumerating and token-safe.

> **Branch:** `feat/ft-010-r6-password-reset` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

> ⚠️ **Verify against current Better Auth docs** (`better-auth@1.6.23`): the client method
> is `authClient.requestPasswordReset({ email, redirectTo })` (legacy alias
> `forgetPassword`) and `authClient.resetPassword({ newPassword, token })` — confirm names.

---

## Design

### Flow (Better Auth owns the tokens)

1. **`/forgot-password`** — email form → `authClient.requestPasswordReset({ email,
redirectTo: "<origin>/reset-password" })`. This triggers the R4 `sendResetPassword`
   hook (email via `EmailService`).
2. **Email link** → `GET /api/auth/reset-password/:token?callbackURL=/reset-password` —
   Better Auth validates the reset token and **redirects back to the application with the
   appropriate outcome**: `?token=VALID_TOKEN` (valid) or `?error=INVALID_TOKEN`
   (bad/expired). We build no URLs.
3. **`/reset-password`** — reads `token` / `error` from its own query string. Valid →
   password reset form → `authClient.resetPassword({ newPassword, token })` → success
   state → redirect to `/login`. Invalid/missing → "link expired, request a new one" state.

R6 treats reset tokens as **opaque values supplied and consumed exclusively by Better
Auth** (single-use + expiry are BA's). The token is **read once from the URL and never
persisted** to component state beyond the in-flight submit, `localStorage`, analytics, or
logs.

### Validators (extend the shared group)

- Add `authValidators.forgotPassword` (`{ email }`) and `authValidators.resetPassword`
  (`{ password, confirmPassword }`).
- **Reuse the R5 password policy** for the new password (12–128, untrimmed). Add a
  cross-field refine: `password === confirmPassword` else `validation.passwordMismatch`.

### Security

- **Non-enumerating + idempotent request.** `/forgot-password` **always** shows the same
  "if an account exists, we've sent a link" confirmation — regardless of whether the email
  exists, and regardless of how many times it's submitted (reset requests are intentionally
  repeatable; each new request supersedes prior tokens, per Better Auth). The UI must not
  branch on the result.
- **No open redirect.** `redirectTo` is a **fixed internal** path (`/reset-password`) built
  from our own origin — never user input. Better Auth's `originCheck` also enforces
  `trustedOrigins`.
- **Expired/reused/invalid token** → friendly `?error=INVALID_TOKEN` state with a
  "request a new link" action; never a stack trace or generic 500.
- **Session invalidation on reset is a requirement, not an assumption.** Better Auth
  revokes existing sessions on a successful password reset — **confirm with an integration
  test** (Test Requirements), consistent with the Security Model's "password change
  invalidates other sessions". Security-sensitive behavior must be verified, not assumed.
- Reuse `mapAuthError` for server errors; client uses only `@/lib/auth-client`.

### UI & accessibility

- Reuse `AuthCard`, `TextField`, `PasswordField`, `SubmitButton`, `AuthFormFooter` and the
  `(auth)` layout. Both pages: loading, inline + non-field errors, i18n (extend the `auth`
  namespace, en + fr), dark-mode, responsive.
- **Autocomplete (password-manager UX):** email `autocomplete="email"`; both reset fields
  `autocomplete="new-password"` (the shared `TextField`/`PasswordField` already thread the
  attribute) — reset is a prime autofill/save moment.
- **A11y:** labels + `aria-invalid`/`aria-describedby` wiring the message (already in the
  R5 `FormControl`); `role="alert"` non-field region; focus-first-invalid; the
  `PasswordField` reveal button has an `aria-label` and is keyboard-operable (from R5).
- **Network failure** (not a token/validation error) → non-field retry message; **entered
  passwords are preserved** (RHF keeps field values — never clear them on failure).
- **Success state (explicit, so it isn't re-invented):** "Password updated. Please sign in
  with your new password." then redirect to `/login`.

---

## Commit 1 — Reset validators + message keys

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/modules/auth/validators/auth-validators.ts` — add `forgotPasswordSchema`
   (`{ email }`) and `resetPasswordSchema` (`{ password, confirmPassword }` with a refine
   on match → `validation.passwordMismatch`, path `confirmPassword`). Reuse the existing
   `password` rule. Add to the `authValidators` group + export inferred types.
2. **`src/modules/auth/constants/auth-routes.ts`** — `AUTH_ROUTES` (`login`, `register`,
   `forgotPassword`, `resetPassword`, `home`). Reference these instead of hardcoded path
   strings across the auth feature (retrofit the R5 `/login`/`/register` links too — small,
   keeps FT-020+ clean). One place to change a route.
3. `auth` message keys (en + fr): `forgotPassword.*`, `resetPassword.*` (incl.
   `resetPassword.success` = "Password updated. Please sign in with your new password."),
   `fields.confirmPassword`, `validation.passwordMismatch`, `errors.invalidToken`.
4. Unit tests: reset schema rejects mismatched passwords + sub-policy passwords; forgot
   schema validates email.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Commit**

```
feat: add password-reset validators and message keys
```

---

## Commit 2 — Forgot-password page

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/app/(auth)/forgot-password/page.tsx` + `ForgotPasswordForm` — RHF +
   `zodResolver(authValidators.forgotPassword)`, `authClient.requestPasswordReset({ email,
redirectTo: \`${window.location.origin}/reset-password\` })`.
2. **Always** show the same confirmation state on submit (non-enumerating) — even on
   error, surface the generic sent-confirmation (log unexpected failures via a toast only
   for true network errors, still not revealing account existence).
3. Link back to login; extend `auth` keys.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Commit**

```
feat: add forgot-password request page
```

---

## Commit 3 — Reset-password page

**Time:** one day · **Complexity:** 3/5

**Steps**

1. `src/app/(auth)/reset-password/page.tsx` — read `token` / `error` from `searchParams`
   (async in Next 16). If `error` or no `token` → render the "link invalid/expired" state
   with a link to `/forgot-password`. Else render `ResetPasswordForm`.
2. `ResetPasswordForm` — RHF + `zodResolver(authValidators.resetPassword)`, `PasswordField`
   ×2 (new + confirm), `authClient.resetPassword({ newPassword, token })`. On success →
   toast + `router.replace("/login")`; on error (`mapAuthError`, e.g. token expired
   mid-flow) → non-field message with a "request a new link" affordance.
3. Extend `auth` keys.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.
- Manual (needs real Resend creds): request reset → email link → set new password → log in
  with it (writes to live DB — your call).

**Commit**

```
feat: add reset-password page
```

---

## Test Requirements

Authored under R11 / the R9 harness. For R6:

### Unit

- `authValidators.resetPassword` — accepts matching valid passwords; rejects mismatch
  (`passwordMismatch` on `confirmPassword`); rejects a sub-policy password.
- `authValidators.forgotPassword` — validates email (normalized).

### Component (Vitest + jsdom)

- `ForgotPasswordForm` — submit shows the confirmation state; renders the **same** state
  whether the mocked client resolves ok or error (non-enumerating).
- `ResetPasswordForm` — mismatch shows the inline error; success calls `resetPassword`
  with the token then navigates; a mapped error renders in the non-field region.
- `ResetPasswordForm` — **double-submit fires only one `resetPassword` request** (pending
  guard), consistent with the other FT-010 forms.
- Reset **page** — with `?error=INVALID_TOKEN` (or no token) renders the invalid-link
  state and does **not** render the form.

### Integration (Vitest)

- **Session invalidation** — after a successful password reset, a previously-issued
  session no longer authenticates (assert against the auth API / adapter; email mocked).
  This pins the security-sensitive behavior rather than assuming it.

### E2E (later, R11)

- Request reset → intercept link → set new password → login — part of the R11 journey.

---

## Definition of Done for R6

- [x] `authValidators.forgotPassword` + `resetPassword` (match refine, reused password
      policy); inferred types; unit tests.
- [x] `AUTH_ROUTES` constants replace hardcoded auth paths (incl. R5 links).
- [x] `/forgot-password` — request page, **non-enumerating + idempotent** confirmation,
      i18n, states.
- [x] `/reset-password` — reads token/error from the URL (token opaque, read once, never
      persisted); invalid/expired state with a "request new link" action; reset form →
      explicit success message → `/login`; passwords preserved on network failure (RHF); i18n.
- [x] Tokens opaque, supplied/consumed only by Better Auth (single-use + expiry).
- [x] **Session invalidation on reset confirmed by an integration test.** — **Closed in R11
      (2026-07-03).** The integration pass found this was **not** Better Auth's default: it
      revokes sessions on reset only when `emailAndPassword.revokeSessionsOnPasswordReset`
      is set, which the app config was missing — so a reset left existing sessions valid (a
      security defect). The flag was added to `auth.ts` and a regression test now asserts the
      behavior (a pre-reset session no longer authenticates). See R11 · C2.
- [x] No open redirect (`redirectTo` is a fixed internal path).
- [x] Reuses `(auth)` layout + shared components + `mapAuthError`; client uses only
      `auth-client`.
- [x] Accessibility — labels, `aria-invalid`/`aria-describedby`, `role="alert"`, focus,
      `autocomplete="new-password"`, keyboard-operable reveal button; dark-mode; responsive.
- [x] Double-submit guarded (one `resetPassword` request).
- [x] i18n `auth` keys added in en + fr; no hardcoded strings.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Status: R6 COMPLETE (2026-07-02).** Pending user commits.
Verified: 74 tests green; all four auth routes build. **One DoD item (session-invalidation
integration test) deferred to R11** — see above. Live reset flow not manually exercised
(needs real Resend creds + writes to Neon — your smoke run).

> **Next:** R8 — route protection (dashboard guard via `requireUser`, validated `next`
> redirect) and the `(auth)`-group redirect for logged-in users; R7 (verification flow) if
> not already done.
