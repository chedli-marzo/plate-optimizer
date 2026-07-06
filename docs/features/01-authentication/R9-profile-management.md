# R9 — Profile management

**Feature:** FT-010 · Authentication
**Depends on:** R2 (Better Auth server instance), R3 (session helpers), R4 (transactional email), R5 (auth UI + validators), R8 (route protection / `(dashboard)` guard)
**Status:** R9 COMPLETE (2026-07-03) — C1+C2+C3 implemented, all gates green. Pending user commits.
**Last Updated:** 2026-07-03

> The authenticated user manages their own account at `/dashboard/settings`:
> **update display name**, **change password** (→ invalidate all _other_ sessions),
> and **change email** (→ re-verify). First real **Server Actions** + first long-lived
> domain **service** in the codebase. Every mutation is scoped to the **session** user;
> a client-supplied user id is never accepted (Security Model → Authorization).

---

## Design

### The core decision — Better Auth owns the auth tables

**Decision:** For auth-owned tables (`user`, `session`, `account`, `verification`),
**Better Auth's server API is the only write interface.** `profile.service`
orchestrates `auth.api.*` rather than writing through Prisma. ADR-012 still applies —
**UI → Server Action → Service → Data Access** — but in this bounded context Better
Auth _is_ the data-access layer. Prisma repositories remain the pattern for
application-owned entities (projects, parts, nesting — FT-020+).

```text
Application entity          Authentication entity
  → Service                   → Service
  → Repository                → Better Auth server API
  → Prisma
```

Both still satisfy ADR-012: the service owns the business logic; only the persistence
implementation differs. Why no `UserRepository` for the display name:

- **Password change** must re-hash with Better Auth's configured hasher and
  **revoke all other sessions** (`revokeOtherSessions: true`). A raw
  `prisma.user.update({ password })` bypasses hashing (there is no plaintext column)
  and leaves stale sessions valid — a security regression.
- **Email change** must trigger **re-verification** (see below); Prisma cannot.
- **Display name** _could_ be a plain update, but routing it through the same API keeps
  one write path and keeps Better Auth's session/user snapshot consistent.

Splitting one entity's writes across two mechanisms (Prisma for name, Better Auth for
password/email) invites drift and a future `prisma.user.update({ password })`. One
owner is safer.

> **ADR-012 gets a note** (this task): _"Exception: auth-owned entities use the
> authentication provider's server API as their persistence layer rather than Prisma
> repositories."_ Prevents future confusion.

### The service is framework-independent (a port + adapter)

The service must **not** import `next/headers` or know about HTTP transport. R9 is the
first long-lived domain service, so we isolate Better Auth behind a minimal **port**:

```ts
// src/server/auth/profile.service.ts
export interface AuthProfileGateway {
  updateUser(input: { name: string; headers: Headers }): Promise<void>
  changePassword(input: {
    currentPassword: string
    newPassword: string
    headers: Headers
  }): Promise<void>
  changeEmail(input: { newEmail: string; headers: Headers }): Promise<void>
}

export function createProfileService({ auth }: { auth: AuthProfileGateway }) { … }
```

- The **real gateway** (in `src/server/di.ts`) is a thin adapter delegating to
  `auth.api.updateUser` / `changePassword` (with `revokeOtherSessions: true`) /
  `changeEmail`. Better Auth is confined to this one adapter.
- `Headers` is a **web standard**, not a Next type — passing it keeps the service
  framework-independent while still letting Better Auth resolve the session. The
  **action** calls `await headers()` and passes it in; the service never reaches for
  request state itself.
- Tests inject a mock gateway — no Better Auth, no network, trivial assertions
  (e.g. "`changePassword` forwarded `revokeOtherSessions: true`").
- Buys easier mocks, isolated provider, and a cleaner path if the auth provider is ever
  replaced.

### Layering

```text
UpdateNameForm / ChangePasswordForm / ChangeEmailForm   (client component, "use client")
        │  calls a Server Action
        ▼
settings/actions.ts  ("use server")     app-glue: requireUser() → headers() → Zod → service
        │
        ▼
profile.service.ts   createProfileService({ auth })      business logic, ownership, Result
        │
        ▼
AuthProfileGateway (adapter, di.ts)  →  auth.api.*        Better Auth server API (owns auth tables)
```

### Where the code lives (server-only, physically separated)

The service is **server-only** (depends on `auth.api`), so it lives under `src/server/`,
**not** `src/modules/auth/` (which holds client/shared code — components, validators).
This matches the existing split: the Better Auth instance and session helpers already
live in `src/server/auth/`. The service joins them there, keeping server code physically
separate from anything reachable by a client bundle.

### Server Actions, not client `authClient` calls

R5/R6 forms call `authClient.*` **client-side**. R9 deliberately uses **Server Action →
service**:

- **Server-authoritative:** the target user is derived from the session server-side
  (`requireUser()` + `headers()`); the client never supplies — and cannot spoof — a
  user id.
- **Testable business layer** (satisfies R11 "profile service").
- **Thin UI** (CLAUDE.md): the form calls an action; the action authenticates +
  validates + delegates.

### Action contract & UI update strategy

Actions return a single serializable shape:

```ts
type ActionResult = { ok: true } | { ok: false; error: string } // error = i18n key
// updateName also returns the saved value for optimistic UI:
type UpdateNameResult = { ok: true; name: string } | { ok: false; error: string }
```

- **No `router.refresh()` for a name change** — the form updates its local field
  optimistically from `{ ok: true, name }`. Refreshing the whole route for one field is
  unnecessary.
- **Cache invalidation:** name/email mutations must call `revalidatePath("/dashboard")`
  (or a `revalidateTag`) **inside the action**. Not strictly needed today (no cached
  reads yet), but FT-020 will likely wrap profile reads in `unstable_cache`; documenting
  it now prevents a "why is the name stale?" bug later.
- `confirmPassword` is **UI-only** — the client validator enforces the match; the
  action passes **only** `currentPassword` + `newPassword` to the service. The service
  never receives `confirmPassword`.

### Validators (explicit rules, single source of truth)

Added to `authValidators` (shared client + server):

- **`profileName`** — `z.string().trim().min(1).max(100)` (same rule as `register.name`;
  stated explicitly so no one re-derives a different name rule later).
- **`changePassword`** — `{ currentPassword: min(1), newPassword: <full password
policy 12–128>, confirmPassword }` with two refines: `newPassword === confirmPassword`
  and `newPassword !== currentPassword`.
- **`changeEmail`** — `{ newEmail: <email rule, normalized> }` refined `!== currentEmail`
  (the form gets the current email as context).

### Error mapping (one place)

Extend the existing `map-auth-error.ts` into the single mapper for **both** client
errors (`{ code }`) and server `APIError` (`.body.code`) — `mapAuthErrorCode(code)` over
one `CODE_TO_KEY` table, reused by login/register/reset/verification/profile. The
service catches Better Auth's thrown `APIError` at its edge and normalizes to
`Result<T, { code }>` (mirrors the repository "catch Prisma throw → Result" rule); the
action maps the code to an i18n key, else `errors.generic`.

### Email change — verified Better Auth 1.6.23 behavior

Confirmed against `better-auth/dist/api/routes/update-user.mjs`:

- Requires `user.changeEmail.enabled = true`; rejects `newEmail === current`.
- **Our config (current email is verified):** the stored email is **not** changed
  immediately. Better Auth mints a change-email verification token keyed to the current
  address and invokes the `sendChangeEmailVerification({ user, newEmail, url, token })`
  hook. **The old email stays authoritative until the link is consumed.**
- `updateEmailWithoutVerification` only affects users whose current email is
  _unverified_ — not our case (we require verification), so we leave it off.

### Audit logging (continue R4's convention)

Log via the server logger with `{ event, userId, requestId }` only — **never** the
password, email address, verification URL, token, or hash:

- `profile_name_updated`
- `password_changed`
- `email_change_requested`

### Accessibility & autofill

- Success banners: `role="status"` + `aria-live="polite"`; errors keep `role="alert"`.
- Autocomplete: name → `name`, email → `email`, current password → `current-password`,
  new password → `new-password`.

### File plan

| File                                                   | Action | Purpose                                                                        |
| ------------------------------------------------------ | ------ | ------------------------------------------------------------------------------ |
| `src/server/auth/profile.service.ts`                   | create | `AuthProfileGateway` port + `createProfileService({ auth })`; returns `Result` |
| `src/server/auth/profile.service.test.ts`              | create | unit tests, mock gateway                                                       |
| `src/server/di.ts`                                     | create | real `AuthProfileGateway` adapter (→ `auth.api`) + wired `profileService`      |
| `src/app/(dashboard)/settings/actions.ts`              | create | `"use server"` — `requireUser` + `headers()` + Zod + service; `revalidatePath` |
| `src/app/(dashboard)/settings/page.tsx`                | create | server component; `requireUser`; renders forms with current values             |
| `src/modules/auth/components/update-name-form.tsx`     | create | display-name form (optimistic)                                                 |
| `src/modules/auth/components/change-password-form.tsx` | create | current + new + confirm                                                        |
| `src/modules/auth/components/change-email-form.tsx`    | create | new email — **C3**                                                             |
| `src/modules/auth/validators/auth-validators.ts`       | edit   | `profileName`, `changePassword`, `changeEmail`                                 |
| `src/modules/auth/map-auth-error.ts`                   | edit   | `mapAuthErrorCode` shared for client `{code}` + server `APIError.body.code`    |
| `src/modules/auth/constants/auth-routes.ts`            | edit   | `settings: "/dashboard/settings"`                                              |
| `src/app/(dashboard)/dashboard/page.tsx`               | edit   | link to `/dashboard/settings`                                                  |
| `src/server/auth/auth.ts`                              | edit   | `user.changeEmail.enabled` + `sendChangeEmailVerification` — **C3**            |
| `src/server/email/*`                                   | edit   | `sendChangeEmailVerification` + React Email template — **C3**                  |
| `messages/en.json`, `messages/fr.json`                 | edit   | `settings` namespace + new `auth.validation.*` / `auth.errors.*` keys          |
| `docs/adr/012-data-access-layer.md`                    | edit   | add the auth-owned-entity exception note                                       |

---

## Commits

Each commit leaves the repo green (typecheck, lint, format, build, test) and the app
working. Order lands the service + one working feature first.

**Total: ~2.5 days · Complexity 3/5** (C1 ~1d / C2 ~½d / C3 ~1d). C1 carries the
architectural cost; C2/C3 reuse its shape.

### C1 — Profile service (port + adapter) + settings route + display-name update

**Time:** ~1 day · **Complexity:** 3/5 — establishes the first domain service, DI composition
root, and Server Action; later commits reuse the shape, so most of the cost is here.

- `profile.service.ts`: `AuthProfileGateway` port + `createProfileService({ auth })`
  exposing `updateName` → `Result`; framework-independent (receives `Headers`).
- `src/server/di.ts`: real gateway adapter wrapping `auth.api`, wired `profileService`.
- `settings/actions.ts` — `updateNameAction`: `requireUser()` → `headers()` → parse
  `authValidators.profileName` → `profileService.updateName` → `revalidatePath` →
  `{ ok: true, name } | { ok: false, error }`. Audit-log `profile_name_updated`.
- `map-auth-error.ts` → `mapAuthErrorCode` (shared).
- `profileName` validator; `AUTH_ROUTES.settings`; `settings` i18n namespace (en/fr).
- `settings/page.tsx` (server) renders `UpdateNameForm` with the session's current name.
  `UpdateNameForm` (client) calls the action, updates its field optimistically on
  success (no `router.refresh()`), `aria-live` success + inline non-enumerating error.
- Link `/dashboard` → settings.
- Tests — service `updateName` (mock gateway: success; thrown `APIError` → `Result`
  error); `profileName` validator; component render/submit/success/error.

> **Session-freshness check (implementation time):** confirm `getServerSession()`
> returns the new name after `updateUser` (Better Auth updates the session snapshot). If
> it lags, the optimistic UI still shows the new value; the server view corrects on the
> next request thanks to `revalidatePath`.

### C2 — Change password (invalidate other sessions)

**Time:** half-day · **Complexity:** 2/5 — reuses C1's service/action/form pattern; adds one
gateway method + a validator with two refines.

- `profile.service.changePassword` → gateway → `auth.api.changePassword({
currentPassword, newPassword, revokeOtherSessions: true, headers })`.
- `changePasswordAction` (audit-log `password_changed`).
- `changePassword` validator (see Design — `confirmPassword` UI-only; `new !==
current`).
- `ChangePasswordForm` (three `PasswordField`s; `current-password` / `new-password`).
- Wrong current password → non-enumerating error; other sessions revoked on success,
  current one survives. (Not rate-limited: this runs through a Server Action calling
  `auth.api.*` in-process, which bypasses R10's HTTP-route limiter — see R10.)
- Tests — service forwards `revokeOtherSessions: true`; wrong-password throw → `Result`
  error; validator mismatch + `new==current`; component mismatch + success paths.

### C3 — Change email → re-verify

**Time:** ~1 day · **Complexity:** 3/5 — touches more surface: `auth.ts` config, a new
`EmailService` method + React Email template (en/fr), plus the service/action/form/tests.

- `auth.ts`: `user.changeEmail.enabled = true` + `sendChangeEmailVerification` hook →
  new `emailService.sendChangeEmailVerification` (+ React Email template, en/fr copy).
  Failed send logged + swallowed (R4 hook policy); never log address/URL/token.
- `profile.service.changeEmail` → gateway → `auth.api.changeEmail({ newEmail, headers })`
  (audit-log `email_change_requested`).
- `changeEmail` validator (`newEmail` normalized; `!== current`).
- `ChangeEmailForm` + `changeEmailAction`; success state reflects Better Auth's verified
  behavior: **"a verification link was sent; your email changes once you confirm — the
  current address stays active until then."**
- Tests — service forwards `newEmail`; duplicate/`APIError` → mapped `Result` error;
  validator invalid + `new==current`; component paths.

> **Skip C3?** Say "skip C3" — the settings page ships name + password only (no dead
> email UI), and the DoD line drops. Recommendation: include it (completes the feature,
> reuses R4 email infra, one service surface to test).

---

## Edge cases

- **Wrong current password** → rejected, non-enumerating. (Not covered by R10's limiter —
  the Server Action calls `auth.api.*` in-process, bypassing the HTTP-route middleware.)
- **New password == current** → rejected client + server (refine).
- **New email == current** → rejected by validator _and_ Better Auth; no re-verification.
- **Email already in use** → Better Auth handles it; map to a non-enumerating message.
- **Session expiry mid-edit** → the action's `requireUser()` redirects to `/login`.
- **Name whitespace-only / >100 chars** → validator rejects (`trim().min(1).max(100)`).
- **Concurrent other-session use during password change** → those sessions are revoked;
  their next request redirects to `/login` (also exercises the R6-deferred invalidation
  behavior).
- **Better Auth API down / unexpected throw** → service catches → `Result` error →
  `errors.generic`; never a 500 with internal detail; logged server-side.

---

## Test Requirements

### Unit (Vitest)

- **Validators** — `profileName`, `changePassword` (mismatch, `new==current`, policy),
  `changeEmail` (invalid, `new==current`); accept valid, reject invalid.
- **`profile.service`** (mock `AuthProfileGateway`):
  - `updateName` — success `Result`; thrown `APIError` → normalized `Result` error.
  - `changePassword` — asserts `revokeOtherSessions: true` forwarded; wrong-password
    throw → `Result` error; **`confirmPassword` never reaches the gateway**.
  - `changeEmail` (C3) — forwards `newEmail`; duplicate throw → mapped `Result` error.
- **`mapAuthErrorCode`** — known codes → keys; unknown → `errors.generic`.
- **Components** (jsdom) — each form: renders, validation blocks submit, success path
  (mock action) shows the `aria-live` banner (+ optimistic name for update-name), server
  error shows an inline non-enumerating message.

### Integration (Vitest)

- `updateNameAction` / `changePasswordAction` with a **mock service**: unauthenticated →
  redirect; invalid input → error result (service **not** called); valid → service
  called with session-derived identity (**no client id accepted**); `revalidatePath`
  invoked on success.

### Security / hardening

- **Ownership** — the action accepts no `userId` field; a forged/extra id in the payload
  is ignored (identity comes from the session only).
- **Password change invalidates other sessions; current survives** — asserts the flag
  here; full DB assertion is the R6-deferred integration test (R11).
- **No sensitive data logged** — audit events carry only `{ event, userId, requestId }`.

### E2E (Playwright) — folded into the R11 journey

- Login → settings → change name (persists after reload) → change password → the old
  session/tab is logged out, current stays → (C3) request email change → verification
  pending, current email still active.

---

## Definition of Done

- [x] Better-Auth-as-auth-data-layer confirmed; **ADR-012 exception note added**.
- [x] `profile.service` is framework-independent (no `next/headers`), returns `Result`,
      DI-wired via `AuthProfileGateway`, unit-tested with a mock gateway.
- [x] Server Actions authenticate (`requireUser`) + validate (Zod) + delegate only;
      `confirmPassword` never leaves the action.
- [x] Identity derived from the session only; no client-supplied id accepted.
- [x] Password change forwards `revokeOtherSessions: true`; current session survives.
- [x] Email change (C3) re-verifies; current email authoritative until confirmed.
- [x] Mutations `revalidatePath("/dashboard")`; name update is optimistic (no full refresh).
- [x] Audit events logged (`profile_name_updated`, `password_changed`,
      `email_change_requested`); nothing sensitive logged.
- [x] Error mapping centralized in `mapAuthErrorCode`; messages non-enumerating.
- [x] i18n en/fr for all new strings (incl. email copy); no hardcoded text.
- [x] Loading + `aria-live` success + error states on every form; responsive; dark mode.
- [x] typecheck, lint, format, build, `pnpm test` all green.
- [x] `01-authentication.md` acceptance box + this doc updated on completion.

---

## Completion notes (2026-07-03)

**Delivered:** C1 (display name), C2 (change password → revoke other sessions), C3 (change
email → re-verify). **125 tests green** (up from 94): profile service (mock gateway),
`changeEmail`/`changePassword`/`profileName` validators, three form components (jsdom),
`sendEmailChangeNotification` in EmailService + render layer. typecheck · lint · format ·
build all pass. `/dashboard/settings` builds (route nests under `dashboard/` — group adds no
segment).

**Design deltas from the original plan (all intentional):**

- **C3 email flow** — Better Auth 1.6.23 has **no `sendChangeEmailVerification` hook**. For a
  verified current email, `changeEmail` emails the verify link to the **new** address via the
  existing R4 `sendVerificationEmail` hook; the stored email is authoritative until confirmed.
  So `user.changeEmail.enabled = true` is the only auth config. The shared verification copy was
  **neutralized** to fit both signup and change (subjects/CTA unchanged → R4/R7 tests stayed
  green), and the **old address gets an explicit security heads-up** (`sendEmailChangeNotification`,
  best-effort) sent from the action.
- **`revokeOtherSessions: true`** lives in the **service** (business policy), passed through the
  port — asserted at the service boundary.
- **`changeEmail` validator is a factory** `authValidators.changeEmail(currentEmail)` (static Zod
  can't self-reference the current email); both form and action call it with the session email.
- **`INVALID_PASSWORD`** (wrong current password) maps to a specific, non-enumerating message —
  it's the authenticated user's own password.

**Closed in R11 (2026-07-03):** action-level integration tests shipped in R11 · C1
(`updateNameAction`/`changePasswordAction`/`changeEmailAction` with a mocked service — unauth
redirect, invalid-input short-circuit, service-error mapping, `revalidatePath` on success,
session-only targeting). Password-change session invalidation is asserted **behaviorally** in
R11 · C2 (the other session can no longer authenticate; the changing session survives via the
rotated cookie) — pinned as behavior, not a DB-row assertion, so a Better Auth internal change
won't break it. The full Playwright login journey stayed integration/unit-covered (documented
E2E fallback — see R11-tests.md). The live flow was still **not** manually exercised against
Neon/Resend — that remains the user's deploy smoke.

---

**Next after R9:** R10 — rate limiting (Better Auth built-in on login/register/reset/
resend; no hard account lock).
