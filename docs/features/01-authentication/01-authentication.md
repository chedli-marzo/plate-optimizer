# FT-010 — Authentication

**Status:** R1–R11 code-complete (2026-07-03) — all gates green (146 tests + 7 e2e); Neon
migrations applied. Open: user commits + a manual live-Resend smoke (user's deploy step).
**Depends on:** FT-000 (foundation: env, data layer, providers, logging, testing)
**Core modules:** `modules/auth`, `server/auth`, `server/db`, `app/(auth)`, `app/(dashboard)`
**Last Updated:** 2026-07-03

> The first product feature and the **first real database schema + migration**.
> Introduces authenticated user accounts, enabling secure access to user-owned
> resources and protecting project data. Auth is **Better Auth** (ADR-006) on Prisma +
> Neon (ADR-005), transactional email via **Brevo** (ADR-014; this document and the R4
> plan were written against Resend, ADR-010 — the provider changed during implementation,
> the `EmailService` port did not). No social login and no
> free trial in the MVP (P4). See `docs/features/main.md` FT-010 and
> `docs/architecture-design.md` §1/§2.

---

## Security Model & Policies

The concise security reference for this feature; the requirements below implement it.

### Security principles

- Authentication is **server-side only**; the client never decides auth state.
- **Authorization is enforced in services/repositories**, not the UI.
- **Never trust client-provided identifiers.** Ownership always uses the authenticated
  `session.user.id` from the server.
- Validate all redirect targets (internal only).
- Never expose internal auth errors to users.
- **Never log secrets, passwords, tokens, or session cookies** (redaction is in place).
- All sensitive endpoints are rate limited.

### Authorization

- Every authenticated user **owns their own resources**; there are no roles/teams in
  the MVP (RBAC is a non-goal — see Out of Scope).
- Services must **verify ownership** before read/update/delete. Queries scope by owner:

  ```ts
  // ✅ ownership-scoped — the ONLY correct pattern
  where: { id, ownerId: session.user.id }
  // ❌ never — trusts the id alone
  where: { id }
  ```

- This applies from FT-020 onward (when user-owned entities exist); the `ownerId`
  scoping rule is defined here so every later feature follows it.

### Password policy (frontend + backend + tests share this)

- **Minimum 12 characters**, maximum 128. No forced character-class composition
  (length over complexity, NIST 800-63B). Passwords are **never trimmed or normalized**
  (stored via the hash Better Auth manages).
- One Zod schema in `modules/auth/validators` is the single source of truth for both
  the form and the server.

### Email normalization

- Emails are **trimmed, lowercased, and Unicode-normalized (NFKC)** before storage and
  uniqueness checks, so `John@x.com`, ` JOHN@x.com`, `john@x.com` are one account.

### Session lifetime & invalidation

- **Expiry:** 7 days; **refresh** (rolling) every ~1 day of activity. **"Remember me"**
  toggles a persistent vs session cookie. Cookies are `HttpOnly` + `Secure` +
  `SameSite=Lax`.
- **Password change → invalidate all _other_ sessions** (keep the current one).
- **Email change → require re-verification**; session kept.
- **Account deletion → invalidate all sessions.**

### Account lockout

- **MVP: rate-limit only, no hard account lock** — a hard lock enables a
  lockout-DoS (an attacker locks a victim out by failing logins). Revisit progressive
  delays / lockout with monitoring later. Documented so it isn't re-debated.

### Audit logging (via the server logger; never sensitive data)

Log these security events with `{ event, userId?, ip?, requestId }` — **no** passwords,
tokens, or cookies:

- login success / failure, logout
- registration, verification completed
- password reset requested, password changed
- email changed, account deleted

---

## Requirements

### R1 — Auth env, Better Auth install & DB schema (first migration)

- Extend `src/config/env.ts`: make `BETTER_AUTH_SECRET` + `BETTER_AUTH_URL` **required**
  (they were reserved-optional in FT-000). Add Resend vars (`RESEND_API_KEY`,
  `EMAIL_FROM`). Update `.env.example`.
- Add **`DIRECT_URL`** (Neon **unpooled** endpoint) for migrations — `DATABASE_URL`
  stays pooled for runtime. Wire `directUrl` in the Prisma datasource + `prisma.config.ts`.
- Add the Better Auth tables to `prisma/schema.prisma` (`user`, `session`, `account`,
  `verification`) via the Better Auth Prisma schema generator.
- Run the **first migration** against Neon; a live query returns.

### R2 — Better Auth server instance & route handler

- `src/server/auth/auth.ts` (**server-only**) — the Better Auth instance: Prisma
  adapter over the `src/server/db` client, email+password enabled, email verification
  required, session (DB-backed) config, cookie options, `baseURL` from env.
- `src/app/api/auth/[...all]/route.ts` — mount the Better Auth handler (Node runtime).
- Logging via the server logger; secrets never logged (redaction already in place).

### R3 — Auth client & session helpers

- `src/lib/auth-client.ts` (client-safe) — Better Auth React client
  (`signIn`/`signUp`/`signOut`/`useSession`) for Client Components.
- `src/server/auth/session.ts` (server-only) — `getServerSession()` and
  `requireUser()` (redirects to `/login` when unauthenticated) for Server Components,
  Server Actions, and route handlers. **Route protection is server-side, never in
  `proxy.ts`** (proxy is not for auth — CVE-2025-29927).

### R4 — Transactional email (Resend)

- `src/server/email/` (server-only) — Resend client + send helpers.
- React email templates for **verification** and **password reset** (localized copy
  via message catalogs where feasible; links use `BETTER_AUTH_URL`).
- Wire Better Auth `sendVerificationEmail` / `sendResetPassword` hooks to Resend.

### R5 — Registration, login & logout UI

- `app/(auth)/register`, `app/(auth)/login` — forms (React Hook Form + Zod
  validators in `modules/auth/validators`), shadcn fields, i18n, error/loading states.
- Validators enforce the **password policy** and **email normalization** (Security
  Model) — one schema shared by form + server.
- Logout action (client uses `authClient.signOut`; server clears session).
- Redirect authenticated users away from `(auth)` routes.

### R6 — Password reset flow

- `app/(auth)/forgot-password` (request) → sends a reset email (R4).
- `app/(auth)/reset-password` (consume token) → set a new password.
- Token single-use + expiry handled by Better Auth; localized, themed pages.

### R7 — Email verification flow

- After registration, send a verification email; unverified users are blocked from
  the dashboard with a clear "verify your email" state + resend option.
- Verification callback route confirms and redirects.

### R8 — Route protection

- `app/(dashboard)/layout.tsx` — server-side session guard via `requireUser()`;
  redirect to `/login`, **preserving only a validated internal destination** via a
  `next` param (reject external/absolute URLs — see open-redirect edge case).
- `(auth)` group redirects logged-in users to the dashboard.
- A reusable `requireUser()` used by Server Actions/route handlers that mutate data.

### R9 — Profile management

- `app/(dashboard)/settings` — update display name; **change password**
  (re-authenticate → invalidate all _other_ sessions); optionally change email
  (→ re-verify). Backed by `modules/auth/services/profile.service.ts` calling the
  auth/user repository through the ADR-012 flow (API/Action → service → repository →
  prisma).
- **Profile changes affect only the authenticated user** — scope every mutation by
  `session.user.id` (Authorization rules); never accept a client-supplied user id.

### R10 — Rate limiting

- Enable Better Auth's built-in rate limiting on sensitive endpoints (login,
  register, reset, verification resend). Configure sane limits; return clear,
  localized errors on limit. (Revisit a shared `lib/rate-limit.ts` only if needed.)
- **No hard account lock** in the MVP (see Security Model → Account lockout) — rate
  limiting only, to avoid a lockout-DoS.

### R11 — Tests

- Unit: Zod validators, profile service (mock repo), session helpers.
- Integration: auth route handler (sign-up/sign-in happy + failure), verification &
  reset token flows (mocked email), rate-limit rejection.
- E2E (Playwright): register → verify (intercept email link) → login → hit a
  protected route → logout → password reset. Follows the R9 harness `Test
Requirements` convention.

---

## Acceptance Criteria

- [x] A user can register with email + password; a verification email is sent. (R11
      integration: sign-up issues a verification token via the email hook.)
- [x] Unverified users cannot access the dashboard; they see a resend-verification state.
      (R11 integration: unverified sign-in → 403; R7 resend state; R11 e2e: guard redirect.)
- [x] A verified user can log in, and the session persists across reloads. (R11 integration:
      verified sign-in → 200 + `getSession` authenticates. Cross-reload persistence not e2e —
      session behavior is integration-covered.)
- [x] Logout clears the session; protected routes then redirect to `/login`. (R11 e2e:
      unauth `(dashboard)` → `/login`. Sign-out API is Better Auth's; not separately e2e-tested.)
- [x] Password reset works end-to-end (request → email → set new password → login). (R11
      integration: request → captured token → reset → sign-in with the new password; also
      revokes prior sessions.)
- [x] Protected `(dashboard)` routes redirect unauthenticated users to `/login`
      (server-side; **not** via `proxy.ts`). (R11 e2e.)
- [~] Authenticated users are redirected away from `(auth)` routes. Guard logic shipped in
  R8 (`(auth)/layout.tsx`); not e2e-tested here (needs a seeded verified session — the
  documented E2E fallback). Integration/unit-covered.
- [x] Profile: display name update + password change succeed with validation. (R9;
      email change → re-verify also shipped. R11 · C1 adds action-layer integration tests.)
- [x] Rate limiting rejects brute-force attempts with a clear, localized error. (R10 +
      R11 · C2 integration: 429 after the limit via the HTTP handler. Note: Server-Action
      `auth.api.*` calls — change password/email — bypass the HTTP-route limiter; MVP-accepted.)
- [x] `prisma migrate` applies the auth schema against Neon (via `DIRECT_URL`). Both
      migrations applied (`init_auth`, `add_rate_limit`); `migrate status` → up to date.
      A **live-query/Resend smoke** of the full register/verify/reset journey is still the
      user's deploy step.
- [x] No secrets logged; auth errors are meaningful, not internal detail. (Test helpers keep
      captured URLs in-process; no tokens/IPs logged.)
- [x] All FT-000 gates pass: typecheck, lint, format, `pnpm test`, `pnpm e2e`, build.
      (146 unit/integration + 7 e2e green.)

---

## Edge Cases

- **Duplicate email registration** → clear "account exists" (no user enumeration leak
  beyond what's necessary; consistent messaging).
- **Login before verification** → blocked with a resend option, not a generic error.
- **Expired / reused reset or verification token** → friendly "link expired, request a
  new one".
- **Password change with wrong current password** → rejected. (Not rate-limited: it runs
  via a Server Action calling `auth.api.*` in-process, which bypasses R10's HTTP-route
  limiter — see R10.)
- **Session expiry mid-use** → next server action/route redirects to `/login`.
- **Missing `DIRECT_URL`** → migrations fail fast with a clear message (pooled endpoint
  can't run DDL reliably).
- **Email provider (Resend) down** → registration still creates the user but surfaces
  "couldn't send email, resend later"; never 500s silently.
- **Open-redirect on post-login `next` param** → validate/whitelist the redirect target.
- **CSRF / cookie flags** → Better Auth defaults verified (SameSite, Secure, HttpOnly).

---

## Tests

### Unit (Vitest)

- Auth Zod validators (register/login/reset/profile) — accept valid, reject invalid.
- `profile.service` — updates via a mocked repository; enforces rules.
- `requireUser` / `getServerSession` — returns session, redirects when absent (mocked).

### Integration (Vitest)

- Auth route handler: sign-up, sign-in success + failure; verification & reset token
  flows (email mocked); rate-limit rejection.

### Security / hardening (integration where possible)

- **Cross-tab logout** — signing out invalidates the session for other tabs/requests.
- **Expired session** → treated as unauthenticated (redirect, no error).
- **Invalid / tampered session cookie** → rejected, no crash, no detail leaked.
- **Invalid redirect target** (`next=https://evil.com`) → ignored; internal only.
- **CSRF attempt** on a state-changing endpoint → rejected (Better Auth defaults).
- **Password change** invalidates other sessions; the current one survives.

### E2E (Playwright)

- Full journey: register → verify → login → protected route → logout → reset.
- Unauthenticated hit on a `(dashboard)` route redirects to `/login`.

---

## Build Order (execution sequence)

1. R1 — env (+ `DIRECT_URL`) + Better Auth install + schema + first migration.
2. R2 — Better Auth server instance + `[...all]` route handler.
3. R3 — auth client + server session helpers (`requireUser`).
4. R4 — Resend email + verification/reset templates & hooks.
5. R5 — register / login / logout UI.
6. R7 — email verification flow (pairs with R5 registration).
7. R6 — password reset flow.
8. R8 — route protection (dashboard guard + auth-group redirects).
9. R9 — profile management.
10. R10 — rate limiting.
11. R11 — tests (unit/integration/e2e) authored alongside; finalize here.

---

## Exit Criteria

Protected routes are enforced server-side, registration + email verification +
login + logout + password reset all work against Neon, sessions persist, rate
limiting guards sensitive endpoints, and the repo stays green (all FT-000 gates +
new auth tests) — ready for FT-020 to build the authenticated dashboard shell.

---

## Definition of Done

Follows `docs/definition-of-done.md`:

- [ ] TypeScript compiles (strict, no `any`)
- [ ] ESLint passes (incl. layer boundaries + no raw `process.env`/`console`)
- [ ] No duplicated code
- [ ] Responsive UI — auth pages + settings work mobile-first
- [ ] Dark mode — verified both themes
- [ ] i18n — `en`/`fr`, no hardcoded user-facing strings (incl. email copy where feasible)
- [ ] Error handling — meaningful auth errors; no internal detail leaked
- [ ] Loading states — forms + async actions
- [ ] Empty/blocked states — unverified, session-expired
- [x] Tests — unit + integration + e2e per `Test Requirements` (R11: 146 unit/integration + 7 e2e).
- [x] Documentation updated — this file, per-R plan docs, architecture-design §2 (schema)

### Architecture gates

- [ ] No business logic in UI (services own it)
- [ ] Data access only via `src/server/db` + `modules/auth` repositories/services (ADR-012)
- [ ] Auth server instance is `server-only`; client uses `auth-client` only
- [ ] Route protection is server-side (Server Components / `requireUser`), **not** in `proxy.ts`
- [ ] Secrets validated via `env`; never logged (redaction)

---

## Out of Scope (MVP non-goals)

Explicitly deferred — not in FT-010: **OAuth / social login**, **MFA / 2FA**, **magic
links**, **passkeys / WebAuthn**, **teams / organizations**, **RBAC / roles**, **user
invitations**. Keeping these out keeps the surface small and the schema simple.

## Future (intentional extension points)

Design leaves room for, without implementing: OAuth providers, MFA, passkeys, and
organizations. Better Auth supports these as plugins, so adding them later shouldn't
require re-architecting the module.

---

## Open Decisions (confirm before R1)

- **`DIRECT_URL`** — provide the Neon **unpooled** connection string for migrations
  (pooled `DATABASE_URL` stays for runtime).
- **Social login** — out of scope for the MVP (email/password only)? Assumed **yes**.
- **Session strategy** — Better Auth **DB-backed sessions** (default) vs JWT. Assumed
  DB sessions (revocable, simpler).
- **Email templates** — plain React Email components now; full branding later.

---

## Related

- `docs/features/main.md` — FT-010
- ADR-006 (Better Auth), ADR-010 (Resend), ADR-005 (Neon), ADR-012 (data-access layer),
  ADR-013 (logging)
- `docs/architecture-design.md` §1 (structure), §2 (schema), §1.1 (layering)
- `docs/features/00-fondation/` — foundation this builds on
