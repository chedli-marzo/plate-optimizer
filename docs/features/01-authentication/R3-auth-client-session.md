# FT-010 · R3 — Auth Client & Server Session Helpers

**Parent:** [01-authentication.md](01-authentication.md) → Requirement R3
**Depends on:** R2 (Better Auth instance + `/api/auth/[...all]` handler live)
**Goal:** the two consumption surfaces for the R2 auth API — a **client-safe** Better
Auth React client for Client Components, and **server-only** session helpers
(`getServerSession`, `requireUser`) for Server Components, Server Actions, and route
handlers. These are what R5+ (UI) and R8 (route protection) build on.

> **Branch:** `feat/ft-010-r3-auth-client-session` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

> ⚠️ **Verify against current Better Auth docs when implementing** (`better-auth@1.6.23`).
> The React client (`better-auth/react` → `createAuthClient`) and the server session read
> (`auth.api.getSession`) signatures change between versions — confirm the installed
> version's API, don't copy names verbatim.

---

## Design

- **Two surfaces, strict split.**
  - **Client:** `src/lib/auth-client.ts` (**no** `server-only`) — the Better Auth React
    client for use inside Client Components. Exposes `signIn` / `signUp` / `signOut` /
    `useSession`. This is the **only** auth import a client component may use.
  - **Server:** `src/server/auth/session.ts` (**`server-only`**) — session reads for
    Server Components, Server Actions, and Route Handlers **only**; never imported into a
    shared/isomorphic module. Built on `auth.api.getSession`.
- **`baseURL` for the client = `clientEnv.NEXT_PUBLIC_APP_URL`.** The client communicates
  exclusively with this application's own `/api/auth/*` endpoints. It must use the
  **client** env var (`NEXT_PUBLIC_APP_URL`), never the server-only `BETTER_AUTH_URL`
  (that would leak a server module into the client graph). Same origin in practice;
  different var by layer.
- **`authClient` vs named exports.** The named `signIn`/`signUp`/`signOut`/`useSession`
  are the **standard** API — prefer them everywhere. `authClient` is also exported **only
  for advanced Better Auth APIs** not re-exported individually (e.g. plugin methods); it
  is not a second way to do the common actions.
- **`getServerSession()`** → `auth.api.getSession({ headers: await headers() })`; returns
  the session (`{ user, session }`) or `null`. **Pure session lookup — performs no
  redirects or authorization.** For code that branches on auth state (e.g. show a
  different nav).
- **`requireUser()`** → calls `getServerSession()`; if `null`, `redirect("/login")`;
  otherwise returns the authenticated user. The **canonical authentication guard used
  throughout the server layer** (R8's dashboard guard + every mutating Server
  Action/route handler).
  - `next/navigation`'s `redirect()` throws a `NEXT_REDIRECT` control-flow error — **must
    not** be wrapped in a `try/catch` that swallows it (use `unstable_rethrow` if catching
    nearby).
  - **Preserving the intended destination is the caller's job (R8), not this helper's.**
    `requireUser()` has no access to the pathname, so it redirects to a bare `/login`;
    R8's guard builds `redirect(`/login?next=${encodeURIComponent(pathname)}`)` (with the
    open-redirect validation from the parent Edge Cases). Documented so readers don't
    assume this helper preserves `next`.
  - `/login` doesn't exist until **R5** — `requireUser()` will redirect to a 404 until
    then. Acceptable for R3 (no protected routes call it yet); R8 wires the real guards.
- **Never swallow auth-infrastructure errors.** If `auth.api.getSession` throws
  (DB/adapter failure), the error **must bubble** to the global error boundary — do
  **not** `try/catch → return null` (that would silently treat an outage as "logged
  out", a security footgun). `null` means "no session"; a throw means "auth is broken".
- **Request-scoped, never cross-request cached.** Session state is per-request (derived
  from request headers), so **never** wrap these in `unstable_cache()` — it persists
  across requests and would leak one user's session to another. Duplicate calls within a
  single request are safe but do redundant work; if dedup is ever needed, React's
  **request-scoped `cache()`** is the only acceptable wrapper (see Usage).
- **Route protection is server-side only.** Never in `proxy.ts` — Next middleware/proxy
  auth checks are unsafe (CVE-2025-29927). `proxy.ts` stays request-id only.
- **Ownership (Security Model).** These helpers return the authenticated identity;
  downstream services scope every query by `session.user.id` (from FT-020 on). R3 only
  provides the trusted identity source — it never trusts a client-supplied id.

---

## Usage (quick mental model)

- Use **`useSession()`** only inside **Client Components** (reactive session state).
- Use **`getServerSession()`** in a Server Component when rendering **conditionally** on
  auth state (no redirect).
- Use **`requireUser()`** before accessing a **protected resource** (redirects if absent).
- **Never** import `auth-client.ts` into server code; **never** import `session.ts` into
  client/shared code (the ESLint boundaries + `server-only` enforce this).
- If you must dedupe within one request, wrap with React's request-scoped `cache()` —
  **never** `unstable_cache()` (cross-request; leaks sessions).

---

## Commit 1 — Client auth (`src/lib/auth-client.ts`)

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/lib/auth-client.ts` (client-safe, **no** `server-only`):
   ```ts
   import { createAuthClient } from "better-auth/react"
   import { clientEnv } from "@/config/env.client"

   export const authClient = createAuthClient({
     baseURL: clientEnv.NEXT_PUBLIC_APP_URL,
   })

   export const { signIn, signUp, signOut, useSession } = authClient
   ```
   - No secrets, no server imports — safe in the client bundle.
   - Do **not** import `@/server/auth/*` here (would drag `server-only` into the client).
   - Prefer the named exports; `authClient` is exported only for advanced Better Auth
     APIs not re-exported individually (see Design), not as a duplicate of `signIn` etc.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass. `auth-client.ts` imports cleanly in a
  Client Component (no `server-only` violation, no ESLint boundary error).

**Commit**

```
feat: add Better Auth React client for client components
```

---

## Commit 2 — Server session helpers (`src/server/auth/session.ts`)

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/server/auth/session.ts` (**`server-only`**):
   ```ts
   import "server-only"

   import { headers } from "next/headers"
   import { redirect } from "next/navigation"

   import { auth } from "@/server/auth/auth"

   /** The value returned by Better Auth's server session read (session or null). */
   export type ServerSession = Awaited<ReturnType<typeof auth.api.getSession>>

   export async function getServerSession(): Promise<ServerSession> {
     return auth.api.getSession({ headers: await headers() })
   }

   export async function requireUser(): Promise<NonNullable<ServerSession>["user"]> {
     const session = await getServerSession()
     if (!session) redirect("/login")
     return session.user
   }
   ```
   - **`function` declarations with explicit return types** (not arrow consts): clearer
     stack traces, better IDE navigation, project consistency. The `ServerSession` alias
     keeps downstream code readable — no repeated `Awaited<ReturnType<…>>`.
   - No business logic; pure session read + guard. Callable from Server Components, Server
     Actions, and Route Handlers **only** — never a shared/client module.
   - **Do not** `try/catch → return null` around `getServerSession()` — let auth-infra
     errors bubble (see Design).

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.
- `session.ts` is `server-only` (no client bundle import); a throwaway RSC calling
  `getServerSession()` returns `null` when logged out (optional local smoke).

**Commit**

```
feat: add server-only session helpers (getServerSession, requireUser)
```

---

## Test Requirements

Authored under R11 / the R9 harness (Vitest + Playwright). For R3:

### Unit

- `getServerSession` — returns the session when `auth.api.getSession` resolves a session;
  returns `null` when there is none (mock `auth.api.getSession` + `next/headers`).
- `requireUser` — returns the user when a session exists; calls `redirect("/login")` when
  none (mock `redirect`, assert it was called with `/login` and that execution stops).
- `requireUser` / `getServerSession` — when `auth.api.getSession` **throws** (auth-infra
  failure), the error **propagates** (is not swallowed into `null`) — redirect is not the
  only control flow that must be preserved.

### Integration

- `auth-client` — `createAuthClient` initializes with the expected `baseURL`; exported
  `signIn`/`signUp`/`signOut`/`useSession` are defined. (Full flows are R11 e2e.)

_No e2e at R3 (no UI/protected routes yet) — those land with R5 (forms) and R8 (guards)._

---

## Definition of Done for R3

- [x] `src/lib/auth-client.ts` — client-safe Better Auth React client; `baseURL` from
      `NEXT_PUBLIC_APP_URL`; exports `signIn`/`signUp`/`signOut`/`useSession`; no
      `server-only` / no `@/server/*` import.
- [x] `src/server/auth/session.ts` — `server-only`; `getServerSession()` (session|null)
      and `requireUser()` (redirects to `/login` when absent) with explicit return types.
- [x] Auth-infra errors bubble (no `catch → return null`); helpers are request-scoped
      (no `unstable_cache`). Preserving `next` is deferred to R8, documented here.
- [x] Route protection stays server-side; **nothing** added to `proxy.ts`.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Status: R3 COMPLETE (2026-07-02).** Pending user commits.
Verified: 35 tests green; `auth-client.ts` client-safe (no `server-only`),
`session.ts` server-only. Unit tests for the helpers land under R11.

> **Next:** R4 — transactional email (Resend): verification/reset templates + wire Better
> Auth `sendVerificationEmail`/`sendResetPassword` hooks, and **flip
> `requireEmailVerification` on** (deferred from R2).
