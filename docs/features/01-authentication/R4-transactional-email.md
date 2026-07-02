# FT-010 · R4 — Transactional Email (Resend)

**Parent:** [01-authentication.md](01-authentication.md) → Requirement R4
**Depends on:** R2 (Better Auth instance + hooks surface), R3 (session helpers)
**Goal:** send **verification** and **password-reset** email via Resend, behind a
swappable `EmailService` abstraction (ADR-010), and wire Better Auth's
`sendVerificationEmail` / `sendResetPassword` hooks to it — then **flip
`requireEmailVerification` on** (deferred from R2).

> **Branch:** `feat/ft-010-r4-transactional-email` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

> ⚠️ **Verify against current docs when implementing** — `better-auth@1.6.23` hook
> signatures (`emailVerification.sendVerificationEmail`, `emailAndPassword.sendResetPassword`,
> `sendOnSignUp`) and the Resend SDK / React Email component APIs change between versions.

---

## Design

### Layering (transport ← render ← templates)

Three responsibilities, kept separate:

- **Templates** (`templates/*.tsx`) — **presentation only**. React Email components that
  receive already-resolved copy as props. They know nothing about subjects, locales,
  tokens, or transport.
- **Render** (`render/*.ts`) — **presentation + i18n**. Pure functions
  `(locale, url) → { subject, html }`: resolve localized copy (subject **and** body),
  render the template to HTML via React Email's `render()`. **Subjects are generated
  here, not in templates** (a subject is not HTML).
- **EmailService** (`email-service.ts`) — **transport only**. Maps an event
  (`sendVerificationEmail` / `sendPasswordResetEmail`) to its render function, then sends
  the resulting `{ subject, html }` via Resend. No copy, no token handling.

So: **Better Auth hook → EmailService → render → template.** Each layer is one job.

### Key decisions

- **All sending goes through `EmailService` (ADR-010).** No module calls the Resend SDK
  directly — the provider stays swappable. Functional style (ADR-012): a
  `createEmailService({ resend, from, logger })` factory returns
  `{ sendVerificationEmail, sendPasswordResetEmail }`, each returning
  `Result<void, EmailError>` (**never throws**). A `emailService` singleton is the app entry.
- **Reuse the single `Result` — promote it to shared server infra.** `Result`/`ok`/`err`
  live in `src/server/db/result.ts` today with a `DbError` **default** type param — coupled
  to the db layer. R4 is the first second consumer, so **move it to
  `src/server/result.ts`** with a generic default (`E = Error`), and **re-export from
  `src/server/db`** so existing importers (`auth.ts`, health route) don't break. One
  `Result`, no duplicate.
- **Render yourself, don't rely on Resend's `react:` field.** Use `@react-email/render`'s
  `render()` in the render layer to produce HTML, and pass `html` to
  `resend.emails.send()`. This decouples us from Resend's internal rendering and makes
  templates snapshot-testable in isolation.
- **Location:** `src/server/email/` (**`server-only`** — holds the API key). See Structure.
- **Env becomes required.** `RESEND_API_KEY` + `EMAIL_FROM` are optional today; R4 makes
  them **required** in `env.ts`. **Ripple** (same as R1): update `.env`, Vitest
  `test.env`, CI env blocks, and `.env.example` with dummies so boot/tests/build don't break.
- **Resend doesn't throw on API failure** — `resend.emails.send()` returns
  `{ data, error }`. `EmailService` maps a non-null `error` **or a malformed/empty
  response** to `err(EmailError)` and logs it. Callers decide how to surface it.
- **Email delivery failures are recoverable infrastructure failures and must not roll
  back successful account creation** (parent Edge Case). The Better Auth send hook
  **catches/logs** a failed send and returns — it does **not** throw. Registration still
  creates the user; the missing email is recoverable via **resend** (R7).
- **No retries in `EmailService`.** A single send attempt; failures surface as `err`.
  Recovery is **user-driven** (resend verification/reset in R7). Automatic/background
  retries (e.g. Inngest, ADR-008) are a deliberate future extension, not added here — so
  nobody bakes a retry loop into the transport.
- **Token idempotency (Better Auth owns it).** Repeated verification requests are allowed;
  each password-reset request **invalidates prior tokens** per Better Auth's token
  handling. `EmailService` is stateless w.r.t. tokens.
- **Recipient email is assumed already normalized by the auth layer** (trim / lowercase /
  NFKC — Security Model). `EmailService` does **not** normalize; it transports the address
  Better Auth passes.
- **Flip `requireEmailVerification` on (deferred from R2).** With the send hook in place,
  enable `emailAndPassword.requireEmailVerification` + `emailVerification.sendOnSignUp`.
  Better Auth's **built-in** verify endpoint (`/api/auth/verify-email`) consumes the token
  and marks the user verified — functional **before** the R7 UI (R7 adds the "unverified"
  blocked state + resend button + post-verify redirect polish).
- **Hooks are orchestration only** — call `EmailService` + audit-log, nothing else. **No
  email rendering or business logic in `auth.ts`** (keeps the chain
  hook → service → render → template clean instead of accreting logic in the config).
- **i18n (parent DoD, "where feasible").** The render layer resolves copy via next-intl
  `getTranslations` for the user's locale when known, else the default (`en`). No
  user-facing string is hardcoded inside the JSX.
- **Audit logging (Security Model).** Log `{ event, userId, requestId }` for
  `verification_email_sent`, `password_reset_requested`, `verification_completed` — via
  the server logger (see Security for the deny-list).

### Security

- Verification and reset URLs are **opaque, one-time tokens** generated **and** validated
  **only by Better Auth**.
- `EmailService` **never generates or parses tokens**; it only transports the `url`
  Better Auth supplies. Templates render that `url` and **never construct auth URLs**
  themselves (those derive from Better Auth's `baseURL` = `BETTER_AUTH_URL`).
- **Never log:** tokens, verification/reset URLs, Resend API responses, or rendered email
  HTML. Email addresses only where operationally required (and subject to the existing
  `redact()` seam).

### Structure

```
src/server/
  result.ts              # promoted from db/result.ts (generic Result)
  email/
    client.ts            # Resend singleton (server-only)
    errors.ts            # EmailError
    email-service.ts     # createEmailService + emailService singleton (transport only)
    templates/
      auth-action-email.tsx  # ONE shared presentational template (props in) — DRY:
                             # verification + reset are structurally identical
    render/
      render-auth-email.tsx  # shared (locale, namespace, url) -> { subject, html }
      verification.ts        # thin: fills the "email.verification" namespace
      reset-password.ts      # thin: fills the "email.resetPassword" namespace
    index.ts             # barrel
src/i18n/
  messages.ts            # loadMessages(locale) — context-free catalog loader for email
messages/{en,fr}.json    # + "email" namespace (verification / resetPassword copy)
```

> **Deviation from a per-email file split (intentional, DRY):** verification and reset
> share one template + one render base; only subject/copy differ (a namespace arg). i18n
> uses `createTranslator` + a `loadMessages` loader (request-context `getTranslations`
> can't render for an explicit locale — it resolves locale from a cookie).

---

## Commit 1 — Resend deps + required env

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `pnpm add resend @react-email/components @react-email/render`. Installed:
   `resend@6.16.0`, `@react-email/components@1.0.12`, `@react-email/render@2.0.9`.
   `components` = template primitives; `render` = the HTML render utility (we render, not
   Resend).
   > **Note (deprecation is noise):** pnpm warns `@react-email/components` is "no longer
   > supported". This message is published **blanket across all versions** (1.0.6→1.0.12)
   > yet it's `latest`, has ~3.9M weekly downloads, and is the canonical React Email
   > component package — a react-email publishing quirk, not a real abandonment.
   > `@react-email/render` is not flagged. Safe to use; don't chase a "replacement".
2. `src/config/env.ts` — make `RESEND_API_KEY` (min 1) and `EMAIL_FROM` (`z.email()`)
   **required** (drop `.optional()`).
3. **Unblock boot/tests/CI** (same pattern as R1):
   - `.env` — real Resend key + a verified `EMAIL_FROM` (user provides).
   - `vitest.config.ts` `test.env` — add `RESEND_API_KEY` + `EMAIL_FROM` dummies.
   - `.github/workflows/ci.yml` — add both to the build + e2e env blocks (dummy fallbacks).
   - `.env.example` — document both.
4. Extend `env.test.ts` — `RESEND_API_KEY` / `EMAIL_FROM` now required (valid parses;
   missing throws; `EMAIL_FROM` rejects a non-email).

**Verify**

- `pnpm test` (env test green), `pnpm typecheck`, `pnpm lint`, `pnpm build` pass.

**Commit**

```
feat: require Resend env vars for transactional email
```

---

## Commit 2 — EmailService, render layer + templates

**Time:** one day · **Complexity:** 3/5

**Steps**

0. **Promote `Result`:** move `src/server/db/result.ts` → `src/server/result.ts`, change
   the default type param to a generic (`E = Error`), and re-export it from
   `src/server/db` (barrel or a thin `db/result.ts`) so `auth.ts` + the health route keep
   working unchanged. Update the ESLint boundary config if it references the old path.
1. `src/server/email/client.ts` (**`server-only`**) — Resend singleton
   `new Resend(env.RESEND_API_KEY)`.
2. `src/server/email/errors.ts` — `EmailError` (message + optional `cause`), mirroring the
   `DbError` shape.
3. `src/server/email/templates/{verification,reset-password}.tsx` — React Email
   components; **copy in via props** (no subjects, no hardcoded user-facing strings), a
   single CTA button to `url`.
4. `src/server/email/render/{verification,reset-password}.ts` — pure
   `(locale, url) => { subject, html }`: resolve localized `subject` + body copy
   (`getTranslations`), `render()` the template to HTML.
5. `src/server/email/email-service.ts` (**`server-only`**):
   - `createEmailService({ resend, from, logger })` → `{ sendVerificationEmail,
sendPasswordResetEmail }`, each `({ to, url, locale? }) => Promise<Result<void, EmailError>>`.
   - Internally: call the matching render fn → `resend.emails.send({ from, to, subject,
html })` → map `{ error }` / malformed response → `Result`, log failures. **Never throws.**
   - Export `emailService` singleton (real client, `env.EMAIL_FROM`, server logger).
6. `src/server/email/index.ts` — barrel exporting `emailService` + types.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.
- `email-service.ts` is `server-only`; templates render to non-empty HTML in a unit test
  (no live Resend call); the `Result` re-export keeps existing importers green.

**Commit**

```
feat: add EmailService, render layer and React Email templates
```

---

## Commit 3 — Wire Better Auth hooks + require verification

**Time:** half-day · **Complexity:** 3/5

**Steps**

1. `src/server/auth/auth.ts` (**orchestration only** — no rendering/logic):
   - `emailVerification: { sendOnSignUp: true, sendVerificationEmail: async ({ user, url }) => { … } }`
     — call `emailService.sendVerificationEmail({ to: user.email, url })`; on `err`, **log
     and return** (non-fatal); on `ok`, audit-log `verification_email_sent`.
   - `emailAndPassword.sendResetPassword: async ({ user, url }) => { … }` — call
     `emailService.sendPasswordResetEmail(...)`; audit-log `password_reset_requested`.
   - **Flip `emailAndPassword.requireEmailVerification: true`**; remove the R2
     "enabled in R4" comment.
2. Keep the auth doc-comment current ("R4: verification + reset email via EmailService;
   verification required. Rate limiting is R10.").

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.
- Local smoke: sign up → verification email sent (Resend dashboard / test inbox); the
  built-in `/api/auth/verify-email?token=…` link marks the user verified; sign-in blocked
  until then. A forced Resend failure logs and does **not** 500 the signup.

**Commit**

```
feat: wire verification and reset email hooks; require email verification
```

---

## Test Requirements

Authored under R11 / the R9 harness (Vitest + Playwright). For R4:

### Unit

- `env` — `RESEND_API_KEY` / `EMAIL_FROM` now required (valid parses; missing throws;
  `EMAIL_FROM` rejects a non-email).
- **Render layer** — `render/verification` + `render/reset-password` produce non-empty
  HTML containing the CTA `url`, and a locale-appropriate `subject`.
- **Localization** — `locale = "fr"` yields a **French subject and CTA**; `"en"` the
  English ones (localization regresses easily — pin it).
- `EmailService` (mocked Resend):
  - calls `resend.emails.send` with the right `from` / `to` / `subject` / `html`;
  - a returned `{ error }` → `err(EmailError)` (logged);
  - a **malformed/empty response** (no `data`, no `error`) → `err(EmailError)` — not just
    API errors;
  - success → `ok`. **Never throws.**

### Integration

- Auth verification/reset hooks (email mocked): sign-up triggers `sendVerificationEmail`;
  reset request triggers `sendPasswordResetEmail`; a hook whose send returns `err` does
  **not** throw / does **not** fail the operation.

### E2E (later, R11)

- Register → intercept the verification link → verify → sign in — deferred to the R11
  full-journey e2e (needs the R5/R7 UI).

---

## Definition of Done for R4

- [x] `resend@6.16.0` + `@react-email/components@1.0.12` + `@react-email/render@2.0.9`
      installed.
- [x] `RESEND_API_KEY` + `EMAIL_FROM` required in `env.ts`; `.env`, `test.env`, CI, and
      `.env.example` updated; `env.test.ts` covers them.
- [x] `Result` promoted to `src/server/result.ts` (generic default); re-exported from
      `src/server/db`; existing importers unaffected (`health.ts` pins `Result<void, DbError>`).
- [x] `src/server/email/` — `server-only` Resend client + `EmailService` (transport-only,
      `Result`-returning, never throws) + `render/` layer (subject + i18n) + one shared
      presentation template + barrel.
- [x] No module calls the Resend SDK directly (ADR-010) — only via `EmailService`
      (verified: `resend` imported only in `email/client.ts` + type-only in the service).
- [x] Better Auth `sendVerificationEmail` (+ `sendOnSignUp`) and `sendResetPassword`
      wired to `EmailService`; hooks are orchestration-only; failures logged, non-fatal.
- [x] `requireEmailVerification` flipped **on**; R2's deferral comment removed.
- [x] Audit events logged (sent/requested/failed); Security deny-list respected (no
      tokens/URLs/HTML/responses logged).
- [x] i18n — copy resolved by locale (default `en`); no hardcoded strings in JSX.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Status: R4 COMPLETE (2026-07-02).** Pending user commits.
Verified: 44 tests green (env, render en/fr, EmailService ok/API-error/malformed/throws).
**Live send smoke deferred** — needs a real `RESEND_API_KEY` + verified `EMAIL_FROM` (the
`.env` value is a placeholder), and a real sign-up writes to the live Neon DB; run it
when ready: sign up → verification email → `/api/auth/verify-email` → sign-in unblocked.

> **Next:** R5 — registration / login / logout UI (forms with the shared Zod validators
> enforcing the password policy + email normalization from the Security Model).
