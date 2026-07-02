# FT-010 · R2 — Better Auth Server Instance & Route Handler

**Parent:** [01-authentication.md](01-authentication.md) → Requirement R2
**Depends on:** R1 (auth env, `better-auth@1.6.23`, schema + first migration)
**Goal:** turn the minimal R1 instance into the **real** Better Auth server config
(session lifetime, cookie flags, trusted origins) and **mount the HTTP handler** at
`/api/auth/*` so the auth API is live and callable — the foundation R3 (client +
session helpers) and R5+ (UI) build on.

> **Branch:** `feat/ft-010-r2-auth-instance` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

> ⚠️ **Verify against current Better Auth docs when implementing** (`better-auth@1.6.23`).
> Config keys (`session`, `advanced.defaultCookieAttributes`, `trustedOrigins`) and the
> Next.js adapter (`better-auth/next-js` → `toNextJsHandler`) change between versions —
> load the auth skill / check the installed version's docs, don't copy key names verbatim.

---

## Design

- **Config only in R2 — no email, no UI.** R2 owns the server instance shape and the
  route mount. Email sending (verification/reset) is **R4**; the client + `requireUser`
  are **R3**; forms are **R5+**.
- **Session (DB-backed, ADR-006 / Security Model).** `expiresIn = 7 days`,
  `updateAge ≈ 1 day` (rolling refresh on activity). DB sessions stay revocable — needed
  for "invalidate other sessions on password change" (R9) and logout-everywhere.
- **Cookies (Security Model).** `HttpOnly` + `Secure` + `SameSite=Lax`.
  `Secure` is gated on env (`isProduction`) so `http://localhost` dev still works.
  **"Remember me"** is a per-sign-in flag Better Auth already supports (persistent vs
  session cookie) — surfaced in the R5 login form, no extra config here.
- **`trustedOrigins`.** Set from `env.BETTER_AUTH_URL` so CSRF/origin checks pass for our
  own origin and reject others. Add preview/prod origins when those envs exist.
  **Must include the protocol** (`http://localhost:3000`, not `localhost:3000`) or origin
  checks silently fail — already enforced: `env.ts` validates `BETTER_AUTH_URL` with
  `z.url()` (R1), which rejects a protocol-less value at boot. `.env.example` documents
  the full form.
- **⚠️ `requireEmailVerification` stays OFF in R2.** The parent lists "verification
  required" under R2, but the **`sendVerificationEmail` hook is R4** and build order runs
  R4 before R7. Flipping the flag now would let users register yet **never verify**
  (no send path) → locked out. So R2 leaves it off; **R4 flips it on** once the Resend
  hook exists. Documented here so the ordering isn't re-litigated.
- **Route handler = the only HTTP surface.** `app/api/auth/[...all]/route.ts` mounts
  Better Auth's handler via `toNextJsHandler` (from `better-auth/next-js`). **Node
  runtime** (Next 16 default — auth touches Prisma/pg; do **not** force edge). This is a
  catch-all `[...all]` route: sign-up/in/out, session, verification, reset all live under
  `/api/auth/*`. **Not** guarded by `proxy.ts` (proxy is request-id only — CVE-2025-29927;
  auth is never enforced in middleware/proxy).
- **Observability.** Better Auth can log through our server logger; secrets/tokens are
  already redacted (ADR-013). Audit-event logging (login success/failure, etc. — Security
  Model) is wired where the flows land (R5/R7), not here.

---

## Commit 1 — Expand the Better Auth instance

**Time:** half-day · **Complexity:** 3/5

**Steps**

1. `src/server/auth/auth.ts` — extend the R1 instance (keep `server-only`, Prisma
   adapter, `emailAndPassword.enabled`, `secret`, `baseURL`):
   - `session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 }` (7-day expiry,
     ~1-day rolling refresh).
   - `advanced.defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure: isProduction }`
     (import `isProduction`/`isDevelopment` from `@/config/env.client`; `secure` must be
     off on `http://localhost`).
   - `trustedOrigins: [env.BETTER_AUTH_URL]` (protocol included — see Design; `z.url()`
     already guarantees it).
   - **Leave `emailAndPassword.requireEmailVerification` OFF** (R4 flips it) — add a short
     `// enabled in R4 when the Resend send hook exists` comment so it isn't dropped.
   - **Set `appName: "plate-optimizer"`** (not optional) — namespaces the session cookie.
     Without it Better Auth uses a generic default (`better-auth.session_token`) that
     collides with any other Better Auth app on the same host (second local app, ngrok,
     shared preview domain) → bizarre cross-app auth bugs.
2. Keep the R1 doc-comment accurate: update it to say "R2: session + cookies +
   trustedOrigins configured; verification/email hooks + rate limit land in R4/R10."

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass; `auth.ts` still server-only (no client
  bundle import). No behavior needs a running server yet (handler is Commit 2).

**Commit**

```
feat: configure Better Auth session, cookies and trusted origins
```

---

## Commit 2 — Mount the `[...all]` route handler

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/app/api/auth/[...all]/route.ts`:
   ```ts
   import { toNextJsHandler } from "better-auth/next-js"
   import { auth } from "@/server/auth/auth"

   export const { GET, POST } = toNextJsHandler(auth)
   ```
   - **Node runtime** (default in Next 16 — do **not** add `export const runtime = "edge"`).
   - No manual body parsing / no business logic — the route only forwards to Better Auth
     (API-rules compliant: authenticate/delegate, nothing else).
2. Confirm the catch-all resolves: hit a Better Auth endpoint locally, e.g.
   `GET /api/auth/get-session` → `200` with `null`/empty session (no cookie), and the
   sign-up/sign-in endpoints exist under `/api/auth/*`. (Full flows are exercised in
   R5/R11 — here just prove the handler is mounted and reachable.)
   > ⚠️ The session-read endpoint is **`/api/auth/get-session`** in Better Auth
   > (not `/session`) — confirm the exact path in the `better-auth@1.6.23` docs.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.
- `GET /api/auth/get-session` responds (no crash, correct empty-session shape); a bogus
  path under `/api/auth/*` is handled by Better Auth, not a Next 404 from a missing route.

**Commit**

```
feat: mount Better Auth route handler at /api/auth
```

---

## Test Requirements

Authored under R11 / the R9 harness (Vitest + Playwright). For R2:

### Unit

- `auth` instance — imports without throwing under the Vitest `server-only` stub; exposes
  `auth.handler` (and `auth.api`). Session config values are the expected 7-day /
  ~1-day constants (guards against accidental change).

### Integration

- Route handler: `GET /api/auth/get-session` with no cookie returns an empty/`null`
  session (not a 500); the handler is mounted (not a Next 404). Sign-up/sign-in happy +
  failure paths are R11's fuller integration set — a smoke assertion here is enough.
- **Clean to test:** `toNextJsHandler` returns standard Web `Request`→`Response`
  handlers (not `NextRequest`), so the test passes a plain `new Request(...)` to the
  exported `GET`/`POST` — no Next.js internals to mock.

_No e2e at R2 (no UI yet) — the full journey lands with R5+ per R11._

---

## Definition of Done for R2

- [x] `auth.ts` sets DB-backed session (7-day expiry, ~1-day rolling refresh).
- [x] Cookies are `HttpOnly` + `SameSite=Lax`; `Secure` gated on production (dev over
      http still works).
- [x] `trustedOrigins` set from `env.BETTER_AUTH_URL`.
- [x] `requireEmailVerification` deliberately **OFF** with a comment pointing to R4.
- [x] `app/api/auth/[...all]/route.ts` mounts the handler on the **Node runtime**;
      `GET /api/auth/get-session` responds correctly; auth is **not** enforced in `proxy.ts`.
- [x] `auth.ts` stays `server-only`; no client bundle import.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Status: R2 COMPLETE (2026-07-02).** Pending user commits.
Smoke-verified live: `GET /api/auth/get-session` (no cookie) → `200 null`; unknown
`/api/auth/*` → `404` via Better Auth; `x-request-id` echoed (proxy intact).

> **Next:** R3 — auth client (`src/lib/auth-client.ts`) + server session helpers
> (`getServerSession`, `requireUser`); route protection stays server-side, never in
> `proxy.ts`.
