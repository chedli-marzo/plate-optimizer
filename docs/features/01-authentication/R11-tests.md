# R11 — Tests

**Feature:** FT-010 · Authentication
**Depends on:** all of R1–R10 (this is the consolidation pass — it tests what they shipped)
**Status:** PLANNED
**Last Updated:** 2026-07-03

> The final green suite for FT-010. Author the **integration** and **e2e** coverage the
> per-requirement commits deferred, consolidate the deferred assertions (R6 reset
> session-invalidation, R9 action tests + password-change invalidation, R10 rate-limit
> rejection), and tick the parent Acceptance Criteria. **No production code changes
> beyond test-only wiring** (a test auth instance, a mailbox fixture, Playwright setup) —
> R11 proves behavior, it doesn't add features.

---

## What already exists (don't re-author)

The per-requirement commits shipped strong **unit + component** coverage — 129 tests
green. The parent's "R11 — Unit" line is effectively **done**:

- **Validators** · **profile service (mock gateway)** · **error mapper (incl. 429)** ·
  **safe-redirect helper** — the `*.test.ts` under `src/modules/auth` + `src/server/auth`.
- **All auth form components** + **login/reset-password pages** — the `*.test.tsx`.
- **Email render + service** — `render-auth-email.test.ts`, `email-service.test.ts`.

R11 adds the two layers unit/component tests **can't** reach: **action glue** and
**auth-flow behavior**.

---

## Design

### Integration split — behavior, not database semantics

Two distinct integration layers, kept separate on purpose:

**1. Action layer — pure Vitest, no backend.** The three Server Actions are app glue;
mock the service and framework seams (below). Already the pattern for
`profile.service.test.ts`.

**2. Auth flows — a test-only Better Auth instance (memory adapter).** Verified present:
`better-auth/adapters/memory-adapter`. It runs the real sign-up/sign-in/verify/reset/
rate-limit code paths in-process — no Neon, no Docker.

**Scope it honestly — this proves _behavior_, not Postgres semantics.** A memory-backed
instance is a configuration production never runs, so it must **not** be used to claim
verification of transaction semantics, cascade deletes, unique constraints, or DB-backed
rate-limit storage. Those are Better Auth's + Postgres's guarantees. What R11 asserts here
is the **observable behavior** the feature promises:

- request flow (sign-up → sign-in), returned errors, and redirects;
- token flows (verify link, reset link) end to end;
- session invalidation **as behavior** — after a reset / password change, the prior
  session **can no longer authenticate** (see below);
- rate-limit **rejection** (429) on the sensitive path.

**Deferred, documented:** true DB-semantics fidelity (a real test Postgres via
Testcontainers or a disposable local instance) is the upgrade path — **not MVP**. Until
then, DB guarantees are Better Auth's to keep, and we don't fake a pass for them.

> **Verify the Better Auth testing API during implementation** — the memory adapter's
> export/signature and that it honors `requireEmailVerification` + rate-limit special
> rules. If a detail differs, adjust the fixture; the app instance is untouched.

### Assert behavior, never implementation

Session invalidation is asserted **behaviorally**: _the previous session token no longer
authenticates_ — **not** "a session row was deleted." If Better Auth ever switches from
`DELETE` to a `revoked` flag, the feature still holds and the test still passes. Same for
password reset. This keeps the suite from breaking on internal refactors.

### The mailbox fixture

Email is **captured, not sent**: the test instance's `sendVerificationEmail` /
`sendResetPassword` hooks feed a small `mailbox` helper rather than Resend. The helper —
not a raw array — is the API the tests use:

- `mailbox.getLatestVerification(email)` → the token-bearing verify URL
- `mailbox.getLatestReset(email)` → the reset URL
- `mailbox.clear()`

This is how the register→verify and request-reset→set-new-password legs run without any
mail infra, and it keeps tests reading intent, not fixture internals.

### Action-layer assertions

The three actions (`updateNameAction`, `changePasswordAction`, `changeEmailAction`) are
glue: authenticate → validate → delegate → revalidate. Mocking `requireUser`,
`profileService`, `next/headers`, `next/cache`, `emailService`, each asserts:

- **Unauth** → the `requireUser` redirect propagates (not swallowed by the try/catch).
- **Invalid input** → short-circuits **before** the service is called; returns the shared
  field key, never echoes the value.
- **Service error** → mapped to the expected i18n key.
- **Success** → `revalidatePath` called; returns `{ ok: true, … }`; change-email also
  fires the best-effort notification and **doesn't fail** when it throws.
- **Authorization** → the action only ever acts on the **session** user; a forged id in
  the payload is ignored.

### E2E scope — browser & routing only

Clean layer boundary: **integration owns email / tokens / reset / verification**; **e2e
owns the browser, routing, and redirects**. Playwright covers:

- unauth hit on a `(dashboard)` route → `/login`;
- authed user on an `(auth)` route → redirected away;
- **login → protected route → logout → redirect** against a seeded, pre-verified user;
- **safe-redirect regression** — `GET /login?next=https://evil.com`, log in, land on
  `/dashboard` (the external target is ignored). This is one of R8's core security
  behaviors and is worth an end-to-end check.

**Seeding — no hidden routes.** A Playwright **global-setup** creates the verified user
through the app's **own public auth API** (sign-up, then verify via the mailbox capture
transport — a test-only email transport selected by env, **not** an app route), then saves
`storageState` for the authed specs. If an infra-free verified-seed proves impractical at
implementation, keep the unauth redirect + safe-redirect specs (still high value) and
leave the login-journey leg integration-covered — documented, not a silent gap.

### File plan

| File                                                     | Action | Purpose                                                    |
| -------------------------------------------------------- | ------ | ---------------------------------------------------------- |
| `src/app/(dashboard)/dashboard/settings/actions.test.ts` | create | action-layer integration tests (C1)                        |
| `tests/support/mailbox.ts`                               | create | mailbox capture helper (C2)                                |
| `tests/support/auth-test-instance.ts`                    | create | test-only memory-adapter Better Auth instance (C2)         |
| `src/server/auth/auth-flows.integration.test.ts`         | create | flow behavior + rate-limit 429 (C2)                        |
| `tests/e2e/auth.spec.ts` + global-setup                  | create | routing/redirect + login journey + safe-redirect (C3)      |
| `docs/features/01-authentication/*`                      | edit   | tick parent acceptance/exit; flip R6/R9/R10 deferrals (C3) |

---

## Commits

Each commit leaves the repo green (typecheck, lint, format, build, `pnpm test`; C3 adds
`pnpm e2e`). **Total: ~1.5 days · Complexity 3/5.**

### C1 — Action-layer integration tests (no infra)

**Time:** ~half-day · **Complexity:** 2/5.

Cover the three profile actions per the Design assertions. Mock `@/server/auth/session`,
`@/server/di`, `@/server/email`, `next/headers`, `next/cache` in the
`profile.service.test.ts` style. Closes the R9 action-test deferral.

```text
test(auth): action-layer integration tests for profile Server Actions (R11 · C1)

Cover updateName/changePassword/changeEmail actions: unauth redirect,
invalid-input short-circuit (service not called), service-error mapping,
success + revalidatePath, and change-email notification-failure tolerance.
Pure Vitest with mocked service/session/headers/cache — no DB.

Closes the R9-deferred action-test item.
```

### C2 — Auth-flow integration: fixture + behavior tests

**Time:** ~half-day · **Complexity:** 3/5 — the fixture is the work.

- `mailbox.ts` + `auth-test-instance.ts`: the capture helper and the memory-adapter
  instance mirroring the app config (`emailAndPassword`, `requireEmailVerification`,
  `rateLimit`), email hooks wired to the mailbox. Test-only.
- `auth-flows.integration.test.ts`, **behavioral** assertions:
  - sign-up + sign-in happy path; **unverified** sign-in blocked; wrong password rejected
    (non-enumerating).
  - **verify** — register, `mailbox.getLatestVerification`, complete it, sign-in succeeds.
  - **reset** — request reset, `mailbox.getLatestReset`, set new password, sign-in with
    the new one; **the prior session no longer authenticates** (R6 deferral — behavioral).
  - **password change** — with two sessions, change the password; **the other session no
    longer authenticates**, the current one still does (R9 deferral — behavioral).
  - **rate-limit 429** — **fully isolated** (fresh instance, fresh storage, fresh key) so
    a tripped counter can't leak into other tests; drive `/sign-in/email` past the limit,
    assert 429 (R10 deferral).

```text
test(auth): auth-flow integration fixture + behavior tests (R11 · C2)

Add a test-only memory-adapter auth instance and a mailbox capture helper,
then assert observable behavior (not DB rows) with no external infra:
sign-up/sign-in, verified-only sign-in, email verification, reset and
password-change session invalidation (prior session can no longer
authenticate), and an isolated rate-limit 429.

DB semantics (transactions, cascade) stay Better Auth's guarantee — a real
test-Postgres pass is the documented, non-MVP upgrade.

Closes the R6 (reset), R9 (password-change), and R10 (rate-limit) deferrals.
```

### C3 — Playwright + finalize documentation

**Time:** ~half-day · **Complexity:** 2/5.

- `tests/e2e/auth.spec.ts` + global-setup: unauth `(dashboard)` → `/login`; authed → away
  from `(auth)`; login → protected → logout → redirect; **safe-redirect regression**
  (`next=https://evil.com` ignored). Seed via global-setup + public API (Design).
- Tick the parent **Acceptance Criteria** + **Exit Criteria**; flip the deferred DoD items
  in R6/R9/R10 to done, each pointing at its R11 test.
- Final gate: `typecheck · lint · format · build · pnpm test · pnpm e2e` all green.

```text
test(auth): e2e routing/redirect + login journey; finalize FT-010 (R11 · C3)

Playwright: unauthenticated dashboard access redirects to /login,
authenticated users are redirected away from auth routes, the
login → protected → logout loop works against a seeded verified user, and
an external next= target is ignored (safe-redirect regression). Seed via
global-setup against the public auth API — no hidden test routes.

Tick FT-010 acceptance/exit criteria; mark R6/R9/R10 deferrals done.
```

---

## Edge cases

- **Behavior over implementation** — invalidation is asserted as "prior session can't
  authenticate," so a Better Auth `DELETE`→`revoked` refactor won't break the suite.
- **Rate-limit isolation** — the 429 test uses a fresh instance + storage + key; it never
  shares state with other flow tests (otherwise it's the flaky one everyone hates).
- **E2E seeding must not leak** — seeding goes through the public API in global-setup; no
  dev/test route is added. If infra-free seeding fails, fall back to the redirect +
  safe-redirect specs and note the login leg as integration-covered.
- **Memory adapter ≠ Postgres** — we assert only behavior; DB semantics are explicitly out
  of scope here (real-DB pass deferred), so no assertion depends on adapter internals.

---

## Test Requirements (coverage matrix)

### Unit (Vitest) — already green

Validators, profile service, error mapper, safe-redirect, form components, pages, email
render/service. R11 adds none.

### Integration (Vitest)

- **Actions** (C1) — the three profile actions, all branches.
- **Auth flows** (C2) — sign-up/sign-in (happy + unverified-blocked + wrong-password),
  verification, reset **+ behavioral session invalidation**, password-change **behavioral
  invalidation**, isolated **rate-limit 429**.

### E2E (Playwright, C3)

- Unauth `(dashboard)` → `/login`; authed → away from `(auth)`.
- Login → protected → logout → redirect (seeded verified user).
- Safe-redirect regression: external `next=` ignored → lands on `/dashboard`.
- Email-token legs are integration-covered (C2), not e2e — documented, not a gap.

---

## Definition of Done

- [ ] Action-layer integration tests cover all three profile actions (C1).
- [ ] Memory-adapter fixture + mailbox helper run the real flows with no external infra (C2).
- [ ] Reset **and** password-change invalidation asserted **behaviorally** (prior session
      can't authenticate) — closes the R6 + R9 deferrals; **DB-semantics fidelity deferred**
      to a future real-Postgres pass.
- [ ] Isolated rate-limit 429 asserted (C2) — closes the R10 deferral.
- [ ] E2E covers routing/redirect, the login journey, and the safe-redirect regression (C3).
- [ ] **No production code beyond test-only wiring; no new runtime infra.**
- [ ] No secrets/tokens/URLs/IPs logged by any test helper; captured URLs stay in-process.
- [ ] Parent Acceptance + Exit Criteria ticked; R6/R9/R10 deferred DoD items flipped to
      done with a pointer to the R11 test.
- [ ] `typecheck · lint · format · build · pnpm test · pnpm e2e` all green.

---

**Next after R11:** FT-010 (Authentication) complete — proceed to the next feature per the
roadmap.
