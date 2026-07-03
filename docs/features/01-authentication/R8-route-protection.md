# FT-010 · R8 — Route Protection

**Parent:** [01-authentication.md](01-authentication.md) → Requirement R8
**Depends on:** R3 (`getServerSession` / `requireUser`), R5 (`(auth)` group + `AUTH_ROUTES`),
R7 (verification blocks sign-in — so a session already implies a verified user)
**Goal:** enforce authentication **server-side** on protected routes. Unauthenticated users
hitting a `(dashboard)` route are redirected to `/login` **with a validated internal `next`**
so they land back where they intended after signing in; authenticated users are kept off the
`(auth)` pages. This is the boundary FT-020 builds the dashboard behind.

> **Branch:** `feat/ft-010-r8-route-protection` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

> ⚠️ **Security anchor (CVE-2025-29927):** auth is **never** decided in `proxy.ts`. The proxy
> added here only attaches an `x-pathname` header, which is itself **treated as untrusted input
> and validated exactly like any client-supplied value**. The auth decision lives in
> `requireUser` (a Server Component reading the session), and every redirect target is
> re-validated before use. A spoofed header can at worst produce a wrong — but still internal,
> still validated — redirect hint. It can never grant access.

---

## Design

### Lifecycle (mental model)

```
Anonymous → GET /dashboard
  → requireUser() finds no session
  → redirect /login?next=/dashboard         (next = validated x-pathname)
  → user signs in
  → server-validated next handed to LoginForm
  → router.replace(next ?? /dashboard)      (client never re-validates)
  → /dashboard
```

An authenticated visitor to `/login` or `/register` is short-circuited straight to
`/dashboard` (or a safe `?next`) by the `(auth)` layout — the complement of the above.

### The two guards (complementary)

```
Unauthenticated → /dashboard/*   ── requireUser() ──▶ redirect /login?next=/dashboard/…
Authenticated   → /login|/register ── (auth) layout ─▶ redirect /dashboard (or safe ?next)
```

Both are **server-side** and already half-built:

- `requireUser()` (R3) reads the session and `redirect("/login")` when absent. R8 upgrades
  it to preserve a **validated** `next`.
- The `(auth)` layout (R5) already redirects a logged-in user away; R8 points it at the
  dashboard and teaches it to honor a safe `next`.

### Why a `proxy.ts` — and why it's safe

A Server Component (the `(dashboard)` layout) **cannot reliably read its own request path** in
Next 16 — there is no public API for it inside `layout.tsx`. The accepted pattern is a thin
**proxy** (Next 16's renamed middleware) that copies the incoming pathname into a request
header (`x-pathname`) the server tree can read via `headers()`.

This does **not** reintroduce the CVE risk:

- The proxy makes **no auth decision** and reads **no session** — it only forwards a string.
- `requireUser` still independently reads the session; that is the sole gate.
- The `x-pathname` header is **treated as untrusted input and validated exactly like any
  client-supplied value** — passed through `toSafeInternalPath` before it ever becomes a
  `next`, so a spoofed/garbage header degrades to "no next" (fall back to `/dashboard`), never
  to an open redirect or an access grant.

**Alternative considered — no proxy, plain `redirect("/login")` (no `next`).** Simpler, zero
new files, still satisfies the core AC. Rejected because the parent R8 explicitly requires a
validated `next` round-trip, and the UX cost (always dumping the user on the dashboard root)
is real. The proxy is ~15 lines and strictly informational.

### `toSafeInternalPath` — the security core

One pure, unit-tested function is the single gate for every redirect target (login `next`,
auth-group `next`). It returns a safe path or `null`; callers fall back to a fixed internal
default. Accept **only** same-origin absolute paths; reject anything that could escape origin:

| Input                                                    | Result  | Why                                     |
| -------------------------------------------------------- | ------- | --------------------------------------- |
| `/dashboard`, `/a/b?x=1#f`                               | ✅ pass | plain internal path (query + hash kept) |
| `https://evil.com`, `http:evil`                          | ❌ null | absolute / scheme                       |
| `//evil.com`, `/\evil.com`, `\\evil`                     | ❌ null | protocol-relative / backslash tricks    |
| `javascript:alert(1)`, `data:…`                          | ❌ null | scheme, no leading `/`                  |
| `%2F%2Fevil.com` (encoded `//`), `%5Cevil` (encoded `\`) | ❌ null | decode, then re-check                   |
| `/dashboard/../login`, `/./dashboard`                    | ❌ null | traversal segment (`.`/`..`)            |
| `""`, non-string, `/login`, `/register`                  | ❌ null | empty / would loop back to auth         |

Rules:

- Must be a string; must start with a single `/` **not** followed by `/` or `\`.
- Must not contain a scheme (`:` before any `/`).
- Decode once (`decodeURIComponent`, guarded) and re-test, to defeat encoded payloads —
  including encoded slash (`%2F`) and **encoded backslash (`%5C`)**, a commonly-overlooked
  Windows-style trick.
- **Query string and fragment are preserved** — they never leave the application's origin, so
  `/dashboard?a=1#tab` is a valid target.
- **Traversal segments are rejected, not normalized.** Any path containing a `.` or `..`
  segment (e.g. `/dashboard/../login`, `/./dashboard`) returns `null`. Rejecting is
  unambiguous and avoids the question of what a normalized path should collapse to — the
  caller falls back to `/dashboard`.
- Reject paths that resolve into the `(auth)` group (`/login`, `/register`, …) to avoid
  post-login bounce loops.

### Route shape

Route groups don't add a path segment, so `(dashboard)/page.tsx` would be `/` and collide with
the public `app/page.tsx`. The protected landing therefore lives at
**`(dashboard)/dashboard/page.tsx` → `/dashboard`**. Add `AUTH_ROUTES.dashboard = "/dashboard"`
(keep `home = "/"` as the public marketing route).

### `requireUser()` returns the full session

R3's `requireUser` returns just `user`. R8 changes it to return the **full `ServerSession`**
(non-null), because FT-020+ will routinely need `session.session.id`, `expiresAt`, etc. — and
a `user`-only return forces layouts to call `getServerSession()` a second time, duplicating the
lookup. Callers destructure what they need:

```ts
const { user } = await requireUser() // common case
const session = await requireUser() // when the session record is needed
```

Only the new `(dashboard)` layout calls `requireUser` today (the `(auth)` layout uses
`getServerSession`), so the signature change has a single call site.

### After-login destination

`LoginForm` currently does `router.replace(AUTH_ROUTES.home)`. It becomes
`router.replace(next ?? AUTH_ROUTES.dashboard)`, where `next` is passed as a prop **already
validated server-side** by the login page. **The client never validates or transforms `next`
— it receives an already-validated value from the server**, reinforcing the trust boundary.
The `(auth)` layout likewise redirects an authenticated visitor to the validated `next` or
`/dashboard`.

### Scope boundary

R8 ships the **guard + one placeholder protected page** (a minimal "you're in" shell, i18n,
dark-mode). This is _authentication_ of the route group; **authorization of dashboard
functionality** (owner-scoped resources) arrives with FT-020. Settings
(`/dashboard/settings`) is **R9**.

### Security / UX

- **Server-side only.** The only auth gate is `requireUser` in the `(dashboard)` layout. No
  client check, nothing in `proxy.ts`.
- **Every redirect target is treated as untrusted input regardless of its source** — the
  `?next` query, the `x-pathname` header, both flow through `toSafeInternalPath` server-side.
  The client receives an already-safe value. Invalid/external → dropped, fall back to
  `/dashboard`.
- **No auth-group loops.** A target that points into `(auth)` is rejected.
- **Session already implies verified** (R7 blocks unverified sign-in), so the guard needs no
  extra verification check — a session is sufficient.
- **Session expiry mid-use** → the next server render hits `requireUser` and redirects to
  `/login` (Edge Case in the parent). No stale UI, no crash.
- Reuse `AUTH_ROUTES`/`AUTH_QUERY`; localized (en/fr); accessible; dark-mode. Client uses only
  `@/lib/auth-client`; server guard uses only `@/server/auth/session`.

---

> **Commit ordering:** the guarded `(dashboard)` route must exist **before** anything redirects
> to it, so the route + guard + helper land in Commit 1 and the login/`(auth)` redirect wiring
> lands in Commit 2. After Commit 1 an unauthenticated hit already redirects to
> `/login?next=…`; login simply still lands on `/` until Commit 2 teaches it to honor `next`.
> Both states leave the repo working.

## Commit 1 — Safe-redirect helper + guarded `(dashboard)` group & `x-pathname` proxy

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/modules/auth/safe-redirect.ts` — `toSafeInternalPath(value: unknown): string | null`
   per the table above (single pure function, no deps). Add `AUTH_ROUTES.dashboard = "/dashboard"`.
   (`AUTH_QUERY.next` already exists from R7 — reuse it, no new literals. A later split into
   `PUBLIC_ROUTES` / `DASHBOARD_ROUTES` is a reasonable scaling move but **out of scope** here.)
2. `src/server/auth/session.ts` — `requireUser` now returns the full `ServerSession` (see
   Design) and accepts an optional `next?: string`; when present **and valid** it redirects to
   `` `${AUTH_ROUTES.login}?${AUTH_QUERY.next}=<encoded>` ``. Validation happens here too
   (defense in depth) — a bad `next` is simply omitted from the redirect.
3. `proxy.ts` (repo root, Node runtime) — copy `nextUrl.pathname` (+ search) into an
   `x-pathname` request header via `NextResponse.next({ request: { headers } })`. Matcher
   scoped to app routes (exclude `_next`, static assets, `/api`). Header comment states,
   loudly, that this is **untrusted input, never an auth decision** (CVE-2025-29927).
4. `src/app/(dashboard)/layout.tsx` — Server Component: read `x-pathname` via `headers()`,
   pass it as `next` to `requireUser()`. The guard redirects to `/login?next=…` when there's
   no session; otherwise renders `children`.
5. `src/app/(dashboard)/dashboard/page.tsx` — minimal protected landing that **displays
   authenticated user information retrieved from the server session** (all user data
   originates server-side, never client state); i18n, dark-mode. Placeholder for FT-020.
6. `auth`/`dashboard` message keys (en + fr) for the placeholder page.
7. Tests: `toSafeInternalPath` unit table (the security core); `(dashboard)` layout redirects
   when `getServerSession` → `null` and renders children when a session exists; proxy-spoof
   regression (`x-pathname = https://evil.com` → redirect to `/login` with **no** `next`).

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.
- Manual: logged-out visit to `/dashboard` → `/login?next=/dashboard`. (Post-login landing
  arrives in Commit 2 — for now sign-in still lands on `/`.)

**Commit**

```
feat: guard the dashboard route group server-side
```

---

## Commit 2 — Wire login & `(auth)` group to honor the validated `next`

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/app/(auth)/login/page.tsx` — read `?next` from `searchParams`, pass it through
   `toSafeInternalPath`, and hand the safe value to `LoginForm` as a prop.
2. `src/modules/auth/components/login-form.tsx` — accept `next?: string`; on success
   `router.replace(next ?? AUTH_ROUTES.dashboard)`. The client never re-validates `next`.
3. `src/app/(auth)/layout.tsx` — redirect an authenticated visitor to the validated `?next`
   (parsed from the `x-pathname` header, since layouts don't receive `searchParams`) or
   `AUTH_ROUTES.dashboard` (instead of `home`).
4. Tests: `LoginForm` replaces to a provided `next`, falls back to `/dashboard` when absent;
   defense-in-depth — the login page given an unsafe `?next` passes no `next` to `LoginForm`,
   and `requireUser({ next: unsafe })` redirects to `/login` without a `next` param.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.
- Manual: logged-out `/dashboard` → `/login?next=/dashboard` → sign in → lands on `/dashboard`.
  Logged-in `/login` → `/dashboard`. Tampered `?next=https://evil.com` → ignored, `/dashboard`.

**Commit**

```
feat: return users to their intended page after login
```

---

## Test Requirements

Authored under R11 / the R9 harness. For R8:

### Unit

- **`toSafeInternalPath`** — the security-critical gate. Every row of the Design table: accept
  plain internal paths (with query/hash); reject absolute URLs, protocol-relative (`//`),
  backslash variants (`/\`, `\\`), schemes (`javascript:`, `data:`, `http:evil`), encoded
  payloads (`%2F%2Fevil`), empty/non-string, and paths that loop back into `(auth)`.

### Component / Integration (Vitest + jsdom)

- `LoginForm` — on success replaces to a provided `next`; falls back to `/dashboard` when
  absent (extends the existing R5/R7 suite).
- `(dashboard)` layout — redirects (mocked `redirect`) when `getServerSession` → `null`;
  renders `children` when a session exists.
- **Defense-in-depth, both layers:** (a) the login page, given an unsafe `?next`, passes
  `null`/no-next to `LoginForm`; (b) `requireUser({ next })` given an unsafe `next` redirects
  to `/login` **without** a `next` param — proving neither layer relies on the other.
- **Proxy-spoof regression:** with `x-pathname` mocked to `https://evil.com`, the
  `(dashboard)` guard redirects to `/login` with **no** `next` — validating the "header is
  untrusted input" claim directly.

### E2E (later, R11)

- Logged-out hit on `/dashboard` → `/login?next=/dashboard` → sign in → lands on `/dashboard`.
- Logged-in hit on `/login` → `/dashboard`. Part of the R11 journey.

---

## Definition of Done for R8

- [x] `toSafeInternalPath` — pure, single redirect gate; rejects external/scheme/protocol-
      relative/backslash/encoded (`%2F`, `%5C`)/traversal (`.`,`..`)/control-char variants +
      auth-group loops; preserves query + hash; full unit table.
- [x] `AUTH_ROUTES.dashboard`; reuse existing `AUTH_QUERY.next`; no scattered path literals.
- [x] `requireUser()` returns the full `ServerSession`; accepts optional `next` and preserves
      a **validated** internal `next` → `/login?next=…`; invalid `next` omitted (defense in
      depth).
- [x] `(dashboard)/layout.tsx` — server-side guard via `requireUser`; unauthenticated →
      `/login?next=<current path>`; renders `children` when authed.
- [x] `(dashboard)/dashboard/page.tsx` — placeholder protected page; i18n; dark-mode; responsive.
- [x] `proxy.ts` — sets **informational** `x-pathname` only; **no** auth decision, **no**
      session read; matcher excludes `_next`/static/`/api`; documented against CVE-2025-29927.
- [x] `(auth)` layout redirects authenticated users to validated `?next` or `/dashboard`.
- [x] `LoginForm` lands on `next ?? /dashboard`; `next` validated server-side, never re-derived
      on the client.
- [x] Route protection is **server-side only** — nothing in `proxy.ts`, no client gate.
- [x] i18n `dashboard.*` keys in en + fr; no hardcoded strings.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Status: R8 COMPLETE (2026-07-03).** Pending user commits.
Verified: 94 tests green; `/dashboard` route + Proxy registered in the build. Commit ordering
was swapped from the original draft (guarded route + proxy + helper first, redirect wiring
second) so each commit leaves the repo working — a login redirect to `/dashboard` before that
route existed would have 404'd. Live flow (logged-out `/dashboard` → `/login?next=…` → sign in
→ `/dashboard`) not manually re-run; covered by unit + component + page tests.

> **Next:** R9 — profile management (`/dashboard/settings`: display name, change password →
> invalidate other sessions, change email → re-verify), through the ADR-012 service/repository
> flow.
