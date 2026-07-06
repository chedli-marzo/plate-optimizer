# R10 — Rate limiting

**Feature:** FT-010 · Authentication
**Depends on:** R1 (DB schema + migration flow, `DIRECT_URL`), R2 (Better Auth instance + `[...all]` handler), R4/R5/R6/R7 (the endpoints being limited: login, register, reset, verification resend)
**Status:** R10 COMPLETE (2026-07-03) — C1+C2 implemented, all gates green (129 tests). Pending user commits + migration apply to Neon.
**Last Updated:** 2026-07-03

> Brute-force and abuse protection for the authentication endpoints. Enable **Better
> Auth's built-in rate limiter** (ADR-006), back it with **durable storage** so counters
> survive Vercel's ephemeral serverless instances, and surface a clear, **localized**
> "too many attempts" message. **No hard account lock** (Security Model → Account
> lockout) — rate-limit only, to avoid a lockout-DoS.

> **Note on verification:** the API facts below were checked against the installed
> **`better-auth@1.6.23`** source (`dist/api/rate-limiter/index.mjs`,
> `dist/context/create-context.mjs`). Anything version-specific is flagged **"verify at
> implementation"** so this doc doesn't rot on the next upgrade.

---

## Design

### The core decision — built-in limiter, database-backed storage

Better Auth ships a request rate limiter as first-class config (`rateLimit`). We use it
rather than a bespoke `lib/rate-limit.ts` — it already fronts every `/api/auth/*` route,
keys by IP + path, and returns `429` (the parent doc's "revisit a shared
`lib/rate-limit.ts` only if needed" — it isn't).

**Verified defaults (1.6.23):** `enabled` = production only, `window` = 10s, `max` = 100,
`storage` = `"memory"` (or `"secondary-storage"` if a `secondaryStorage` is configured).

**Storage is the one real decision.** In-memory storage is **worthless on Vercel**: each
serverless invocation may be a **fresh instance**, so an in-memory counter rarely sees
two requests from the same attacker — the limit never trips in production.

| Storage                       | MVP fit       | Notes                                                               |
| ----------------------------- | ------------- | ------------------------------------------------------------------- |
| `"memory"`                    | dev/test only | Per-instance; useless across serverless lambdas.                    |
| **`"database"`**              | ✅            | One extra table, counters shared across instances. No new infra.    |
| `"secondary-storage"` (Redis) | later         | Lower latency, TTL-native, but adds infra we don't have in the MVP. |

**Decision: `storage: "database"`.** Reuses the Neon Postgres we already run — no new
dependency — and shares counters across instances. Verified in source: any `storage`
value other than `"memory"`/`"secondary-storage"` takes the DB-backed branch, which reads
and writes a model named **`rateLimit`** (fields `key`, `count`, `lastRequest`). Redis is
the documented upgrade path if the per-request DB read/write ever gets hot; noted so it
isn't re-debated.

> **DB impact (call out early):** this requires a **new migration** against Neon (via
> `DIRECT_URL`, per R1). The `RateLimit` model is owned by Better Auth exactly like
> `user`/`session` — **generated, never hand-written** (ADR-012 auth-owned-entity
> exception).

### Enabled in every environment (not just production)

The limiter defaults to production-only. We set `enabled: true` explicitly so **preview
deployments are protected** and the **R11 rejection test is exercisable**. The global
window is permissive; the strict limits are the built-in special rules below, so normal
development doesn't trip.

### Limits — lean on Better Auth's built-in special rules

**Verified:** Better Auth already applies **stricter built-in limits** to exactly the
abuse-prone paths — we don't need to hand-write them (and my earlier draft's proposed
`customRules` were actually _looser_ than these):

| Built-in rule (1.6.23)                                                     | Limit       |
| -------------------------------------------------------------------------- | ----------- |
| `/sign-in*`, `/sign-up*`, `/change-password*`, `/change-email*`            | **3 / 10s** |
| `/forget-password*`, `/send-verification-email`, `/request-password-reset` | **3 / 60s** |
| everything else (global default)                                           | 100 / 10s   |

> **Verify at implementation:** these path strings and numbers are internal to
> `getDefaultSpecialRules()` — confirm they still hold for the installed version before
> relying on them.

**Decision: rely on the built-in special rules for the MVP; add `customRules` only if we
want to diverge.** If we ever tune, the numbers go in **one constants object** (not
scattered), consumed by `auth.ts`:

```ts
// only introduced if we override the built-in defaults
const AUTH_RATE_LIMIT = { window: 60, max: 100 } as const
const AUTH_RATE_LIMIT_RULES = {
  // path suffix (after /api/auth)  ->  { window, max }
  // e.g. "/sign-in/email": { window: 60, max: 5 }
} as const
```

These are **configuration values, not security guarantees** — a determined attacker with
many IPs is not stopped by them (see Edge Cases).

### Known gap — Server-Action `auth.api.*` calls bypass the limiter

**Important — it corrects a wording slip in R9.** The limiter is HTTP middleware on the
`/api/auth/*` **route handler**. Even though Better Auth ships default limits for the
`/change-password` and `/change-email` **HTTP** routes, R9's change-password /
change-email run through **Server Actions calling `auth.api.*` directly (in-process)** —
they never hit that handler, so **they are not rate-limited.** R9's edge-case note
("wrong current password → rate-limited (R10)") is therefore inaccurate.

**MVP decision: accept and document.** Those surfaces are **authenticated** (an attacker
must already hold a valid session) and the target is the user's _own_ current password —
low brute-force value. App-level throttling of Server Actions is a **future** item. This
commit **corrects the R9 + parent-doc wording** so the claim matches reality. The
unauthenticated, high-value surfaces — login/register/reset/resend — _are_ covered.

### Surfacing the 429 — one status-aware mapper

**Verified:** a rejection is **HTTP 429** with body `{ message: "Too many requests…" }`
(**no `code`**) and header **`X-Retry-After`** (note: Better Auth's own name, not the
standard `Retry-After`). So a code-only mapper falls through to `errors.generic`.

- **Collapse the two mappers into one public API.** Replace `mapAuthErrorCode` /
  `mapAuthError` with a single **status-aware** `mapAuthError({ status, code })`: if
  `status === 429` → `errors.tooManyRequests`, else map by `code` (unknown → `generic`).
  One mapper, cleaner surface; internal `CODE_TO_KEY` unchanged.
- **New i18n key** `auth.errors.tooManyRequests` (en/fr), **non-enumerating**: "Too many
  attempts. Please wait a moment and try again." We do **not** render the exact
  `X-Retry-After` seconds in MVP copy (avoids leaking limiter internals; keeps the string
  static).
- **Preserve `retryAfter` even though the UI ignores it.** Where the auth-client exposes
  the response, parse `X-Retry-After` into the surfaced shape (`{ status, code,
retryAfter }`) so a future countdown timer is trivial. **Verify at implementation**
  that the auth-client surfaces response headers/status; if it only exposes `status`,
  wire `retryAfter` when it becomes available rather than blocking on it now.

### Audit logging

A 429 is unauthenticated, so there's no `userId` to attribute — we add nothing to the
per-user audit trail. **If** the installed version exposes a suitable error/response hook
(e.g. `onAPIError`), log a lightweight `auth_rate_limited` with `{ requestId, path }`
only — **no IP** (we don't log IPs elsewhere) and never the attempted email/password.
**Verify the hook exists**; if not, skip it (Better Auth already logs storage errors
internally). This is a debuggability nicety, not a requirement.

### File plan

| File                                                                 | Action      | Purpose                                                                              |
| -------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------ |
| `prisma/schema/auth.prisma`                                          | edit        | add the **generated** Better Auth `RateLimit` model (regenerate, per R1)             |
| `prisma/migrations/*`                                                | create      | migration adding the `RateLimit` table (applied via `DIRECT_URL`)                    |
| `src/server/auth/auth.ts`                                            | edit        | `rateLimit: { enabled: true, storage: "database" }` (+ `customRules` only if tuning) |
| `src/modules/auth/map-auth-error.ts`                                 | edit        | collapse to one `mapAuthError({ status, code })`; 429 → `tooManyRequests`            |
| `src/modules/auth/components/*` (login/register/forgot/reset/resend) | edit        | pass `{ status, code }` to the mapper where they surface errors                      |
| `messages/en.json`, `messages/fr.json`                               | edit        | `auth.errors.tooManyRequests`                                                        |
| `docs/features/01-authentication/R9-profile-management.md`           | edit        | correct the "rate-limited" wording (Server-Action gap)                               |
| `docs/features/01-authentication/01-authentication.md`               | edit        | tick the rate-limiting acceptance box on completion; note the gap                    |
| tests (`map-auth-error.test.ts`, component error-path tests)         | edit/create | 429 → `tooManyRequests`; forms show the localized message                            |

---

## Commits

Each commit leaves the repo green (typecheck, lint, format, build, test) and the app
working. **Total: ~1 day · Complexity 2/5** (C1 ~½d — config + migration; C2 ~½d —
client surfacing + tests). Lower architectural cost than R9: no new service, reuses the
R1 migration flow and the existing error-mapping module.

### C1 — Enable the limiter + durable storage (server)

**Time:** ~half-day · **Complexity:** 2/5 — mostly config; the migration is the only
moving part, and R1 established that flow.

- **Regenerate the Better Auth Prisma schema** (same workflow as R1): let the BA CLI /
  generator add the `RateLimit` model to `auth.prisma`; **commit only the resulting
  schema change + the migration** — do not hand-edit the generated model.
- Apply the migration against Neon via `DIRECT_URL` (additive: adds `RateLimit` only, no
  change to existing auth tables — safe).
- `auth.ts`: `rateLimit: { enabled: true, storage: "database" }`, near the other
  top-level options; a short comment explains the storage choice + the Server-Action gap
  and that we rely on the built-in special rules (add `customRules` only if we later
  decide to diverge — then via the `AUTH_RATE_LIMIT_RULES` constant).
- Verify a live 429 at implementation: exceed `/sign-in/email` locally, confirm a `429` +
  `X-Retry-After` (client copy lands in C2).
- Correct R9's edge-case wording (Server-Action `auth.api.*` bypasses this limiter).
- Tests — none strictly new here (config); the rejection path is asserted in R11's
  integration suite. Noted so it isn't mistaken for missing coverage.

> **Migration gate:** `DIRECT_URL` must be set (R1).

**Delta at build:** no BA CLI in the project (R1 hand-wrote the schema too), so the
`RateLimit` model was added by hand to match Better Auth's canonical shape (`key`,
`count`, `lastRequest` + a `key` index) and the migration SQL was written offline (a
shadow DB is needed for `prisma migrate diff --from-migrations`, unavailable here) — a
single additive `CREATE TABLE`. **The migration is not applied to Neon** (user applies
`pnpm db:migrate`/`db:deploy`).

```text
feat(auth): enable Better Auth rate limiting with database storage (R10 · C1)

Enable the built-in request limiter on /api/auth/* (enabled in all envs,
storage: "database" so counters survive serverless instances). Add the
RateLimit model + additive migration. Rely on Better Auth's built-in
special rules; no customRules yet.

Correct R9 wording: change-password/email run via auth.api.* in-process
and bypass the HTTP-route limiter.
```

### C2 — Surface the 429 in the UI (client) + i18n + tests

**Time:** ~half-day · **Complexity:** 2/5 — one mapper change, an i18n key, and updating
the mapper call in the auth forms.

- `map-auth-error.ts`: collapse `mapAuthErrorCode`/`mapAuthError` into one
  `mapAuthError({ status, code })` (429 → `errors.tooManyRequests`, else map by `code`).
  Update all call sites (login, register, forgot-password, reset-password,
  resend-verification) to pass `{ status, code }`.
- Where the auth-client exposes it, capture `X-Retry-After` into the surfaced error shape
  (UI ignores it today — future countdown). Verify the client exposes headers; don't
  block on it.
- `messages/en.json` / `fr.json`: `auth.errors.tooManyRequests` (non-enumerating).
- Tests — `mapAuthError`: `{ status: 429 }` → `tooManyRequests`; `{ status: 400, code:
"INVALID_EMAIL_OR_PASSWORD" }` → existing key; unknown → `generic`. Component: a mocked
  429 shows the localized `role="alert"` message on at least login + forgot-password.

**Delta at build:** forms already pass the whole `error` object to the mapper, and
`BetterFetchError` carries `.status` — so the login/register/reset call sites needed **no
change** (they pick up the 429 automatically); only the mapper signature and the three
`settings/actions.ts` call sites (`{ code }`) changed. **forgot-password + resend
intentionally swallow the `{ error }` result** (non-enumerating — always the same
confirmation), so a 429 there is absorbed silently, by design; the component 429 test is
on **login** instead. `retryAfter` was **not** plumbed — `BetterFetchError` doesn't
cleanly surface response headers and the UI ignores it (deferred per the "wire when
available" note).

```text
feat(auth): surface rate-limit 429s with a localized message (R10 · C2)

Collapse the auth error mapper into one status-aware mapAuthError({ status,
code }): a 429 (which carries no error code) maps to errors.tooManyRequests,
else map by code. Add the en/fr key; update login/register/reset + settings
actions. forgot-password/resend stay non-enumerating (errors swallowed).
```

---

## Edge cases

- **Legitimate user trips the limit** (a few bad tries) → clear localized message;
  **self-heals** after the window (no manual unlock — consistent with no hard lock).
- **Shared public IP** (CGNAT, corporate offices, universities, VPNs) → rate limiting is
  **IP-based**, so many legitimate users behind one IP share a limit. **Acceptable for
  the MVP**; revisit with user-aware or hybrid keys if it becomes a real problem.
- **Distributed / rotating-IP attack** → IP-keyed limiting is partial mitigation only;
  email-verification-required + non-enumerating errors already blunt takeover. Not solved
  here (documented, not a regression).
- **Serverless cold instance** → durable (`database`) storage means the counter is shared,
  so a fresh lambda still sees prior attempts (the whole reason for C1's storage choice).
- **Rate-limiter storage failure** → **verify Better Auth's behavior at implementation.**
  Failing _open_ (allow the request) is generally preferable to denying all
  authentication; confirm and note whichever the installed version does.
- **429 body has no `code`** → the status-aware mapper handles it; without C2 it would
  wrongly show `errors.generic`.
- **Server-Action profile changes** (change-password/email) → **not** limited by this
  mechanism (documented gap above); no false claim of protection.

---

## Test Requirements

### Unit (Vitest)

- **`mapAuthError`** — `{ status: 429 }` → `errors.tooManyRequests`; `{ status: 400, code:
"INVALID_EMAIL_OR_PASSWORD" }` → existing key; unknown → `generic`.
- **Components** — a mocked `429` from the auth-client renders the localized
  `tooManyRequests` message (`role="alert"`) on at least login + forgot-password.

### Integration (Vitest) — folded into R11

- **Rate-limit rejection** — drive the auth handler's `/sign-in/email` past the limit;
  assert a `429`. Storage for the test may be **in-memory** (verified supported —
  `storage: "memory"`) **or** a test database, depending on what's practical; the goal is
  the rejection assertion, not the backend. Satisfies the parent doc's "rate-limit
  rejection" line.

### E2E (Playwright) — R11 journey

- Optional: rapid repeated bad logins surface the "too many attempts" message. Kept light
  (timing-sensitive); the integration test is the authoritative rejection check.

---

## Definition of Done

- [x] Better Auth `rateLimit` enabled in all envs; `storage: "database"`.
- [x] `RateLimit` model added (hand-written to BA's canonical shape — no CLI in the
      project, as with R1) + migration authored. **Migration not yet applied to Neon** —
      user runs `pnpm db:migrate`/`db:deploy` (needs `DIRECT_URL`).
- [x] Built-in special rules relied on (documented); no `customRules` added — constants
      block stays a documented extension point.
- [x] 429 surfaced as a localized, non-enumerating `errors.tooManyRequests` (en/fr) via a
      single status-aware `mapAuthError({ status, code })`; call sites updated.
- [~] `X-Retry-After` **not** preserved — `BetterFetchError` doesn't cleanly expose
  response headers and the UI ignores it; deferred (mapper matches on status).
- [x] Server-Action limiter gap documented; R9 wording corrected (2 spots).
- [x] No hard account lock introduced (rate-limit only).
- [x] No secrets/attempted credentials/IPs logged; 429 leaks no limiter internals.
- [x] typecheck, lint, format, build, `pnpm test` (129) all green.
- [x] `01-authentication.md` rate-limiting acceptance box + this doc updated on completion.

---

## Completion notes (2026-07-03)

**Delivered:** C1 (enable limiter + `storage: "database"` + `RateLimit` model + additive
migration + R9 wording fix), C2 (single status-aware `mapAuthError`, `errors.tooManyRequests`
en/fr, 4 new tests → **129 total green**). typecheck · lint · format · build all pass.

**Design deltas from the plan (all intentional):**

- **`RateLimit` model hand-written**, not CLI-generated — the project has no `@better-auth/cli`
  and R1 set the precedent of hand-authoring the auth schema. Matched BA's canonical shape
  (`key`/`count`/`lastRequest`) + a `key` index; migration SQL written offline (no shadow DB for
  `migrate diff` here) as one additive `CREATE TABLE "RateLimit"`.
- **No `customRules`** — Better Auth's built-in special rules are stricter than the original
  proposal, so we rely on them; the constants block remains a documented extension point.
- **Form call sites unchanged** — they already pass the whole `error`, and `BetterFetchError`
  carries `.status`, so the 429 is picked up automatically; only the mapper + the three
  `settings/actions.ts` sites changed. **forgot-password/resend swallow errors** (non-enumerating),
  so the component 429 test lives on **login**.
- **`retryAfter` not plumbed** — deferred (see DoD).

**Closed in R11 (2026-07-03):** the rate-limit **rejection integration test** shipped in
R11 · C2 — an isolated in-memory instance (`storage: "memory"`) driven through
`auth.handler(Request)` (the limiter is HTTP middleware, so `auth.api.*` bypasses it), asserting
a `429` once `/sign-in/email` exceeds the built-in 3-per-window rule. **Still not manually
exercised** against the live DB-backed limiter on Neon — the `RateLimit` migration must be
applied first (`pnpm db:migrate`). E2E 429 surfacing was not added (timing-sensitive; the
integration test is the authoritative rejection check).

---

**Next after R10:** R11 — tests (unit / integration / e2e), consolidating the deferred
R6 (session-invalidation DB assertion), R9 (action integration tests, E2E journey), and
R10 (rate-limit rejection) items into the final green suite.
