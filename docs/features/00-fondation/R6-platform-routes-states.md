# FT-000 · R6 — Platform Routes & States

**Parent:** [00-foundation.md](00-foundation.md) → Requirement R6
**Depends on:** R4 (Prisma — health DB check, now via `src/server/db`), R5 (providers, tokens, i18n)
**Goal:** the platform's baseline route states — error boundary, 404, loading, and a
health endpoint — so every later feature inherits themed, localized, accessible
fallbacks and an uptime monitoring and deployment verification endpoint for free.

> **Branch:** `chore/ft-000-r6-routes` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

---

## Design

- **App Router special files** live at `src/app/`:
  - `loading.tsx` — route-level Suspense fallback (Server Component).
  - `not-found.tsx` — rendered on `notFound()` or unmatched routes (Server Component).
  - `error.tsx` — per-segment error boundary (**must be a Client Component** — it
    receives `error` + `reset`). Catches errors in the page tree below the root
    layout.
  - `global-error.tsx` — the only boundary that catches errors thrown **in the root
    layout itself**; replaces the whole `<html>`, so it renders its own document.
    Included because `error.tsx` cannot cover layout-level failures.
- **Skeleton primitive:** the shadcn `Skeleton` (a token-driven pulse block) is the
  single reusable loading atom; `loading.tsx` composes it. No bespoke spinners.
- **i18n:** every user-facing string is a translation key (principles §3). Error and
  404 pages are shells → new `error.*` / `notFound.*` namespaces in `en`/`fr`.
  - **Constraint:** `global-error.tsx` renders **outside** `NextIntlClientProvider`
    (it replaces the root layout), so it **cannot** use `useTranslations`. It uses a
    minimal, neutral English fallback by design — documented, not an i18n gap.
- **No `metadata` from these files:** `not-found.tsx`, `error.tsx`, and
  `global-error.tsx` **must not** export a `metadata` object or `generateMetadata`.
  Next.js does not support metadata exports from `error`/`global-error` (Client
  Components) and ignores it on `not-found`. Page/route titles come from the root
  layout's metadata (R5). Documented once here to prevent an accidental export.
- **Theming:** all four use semantic tokens (`bg-background`, `text-foreground`,
  `text-muted-foreground`, shadcn `Button`) — dark-first, no hardcoded colors.
- **Logging (seam now, impl later):** introduce `src/lib/logger.ts` in R6 as a thin
  seam — `export const logger = { error: console.error, warn: console.warn, info:
console.info }`. All R6 boundaries/handlers call `logger.error(...)` from day one.
  **R8 replaces the implementation** (structured logs, request-ID correlation, secret
  redaction) **behind the same interface** — no caller changes. Avoids spreading raw
  `console.*` across the codebase and a later multi-file refactor.
- **Health endpoint (`GET /api/health`):** the route delegates the DB check to the
  **infra data-access layer** — `checkDatabaseConnection()` from `src/server/db`
  (a curried `checkConnection(db)` running a **raw `SELECT 1`** — **never a domain
  model** like `prisma.user.findFirst()`; a raw ping stays valid across every future
  schema migration). It returns a `Result<void, DbError>`; the route maps `ok → 200`,
  `error → 503` and logs `error.cause`. **The route imports no Prisma** — DB access
  stays inside `src/server/db` (architecture §10; see [ADR-012](../../adr/012-data-access-layer.md)).
  **Node runtime** (Prisma needs it) and **`force-dynamic`** (never cached — must
  reflect live DB state). Both bodies carry a **`version`** (app version, for
  debugging / deploy tracking / uptime tooling / support) and an ISO **`timestamp`**.
  No auth (uptime checks + deploy gating). Never leaks the underlying DB error to the
  body.

---

## Commit 1 — Logger seam

**Time:** half-day · **Complexity:** 1/5

**Steps**

1. `src/lib/logger.ts` — a typed seam over the console:
   ```ts
   type LogFn = (...args: unknown[]) => void

   interface Logger {
     error: LogFn
     warn: LogFn
     info: LogFn
   }

   // R6 seam. R8 replaces the implementation (structured logs, request-ID
   // correlation, secret redaction) behind this same interface — callers unchanged.
   export const logger: Logger = {
     error: console.error,
     warn: console.warn,
     info: console.info,
   }
   ```
2. No `console.*` outside this file from here on (R6 boundaries/health use `logger`).

**Verify**

- `pnpm typecheck`, `pnpm lint` pass.

**Commit**

```
feat: add logger seam over console (impl deferred to R8)
```

---

## Commit 2 — Loading UI + skeleton primitive

**Time:** half-day · **Complexity:** 1/5

**Steps**

1. Add the shadcn skeleton primitive (lands in `src/shared/components/ui`):
   ```bash
   pnpm dlx shadcn@latest add skeleton
   ```
2. `src/app/loading.tsx` (Server Component) — a themed, **layout-neutral** placeholder
   built from `Skeleton` blocks (no forced centering — future dashboard pages won't
   load centered; skeletons should approximate the eventual layout). Uses semantic
   tokens, mobile-first, respects `prefers-reduced-motion` (shadcn pulse already does).

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass.
- Skeleton renders in both themes (eyeball at `/dev` gallery — add a variation).

**Commit**

```
feat: add loading UI and skeleton primitive
```

---

## Commit 3 — Not-found page

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Add `notFound.*` keys (title, description, back-home CTA) to `messages/en.json`
   and `messages/fr.json`.
2. `src/app/not-found.tsx` (Server Component) — localized (`getTranslations`),
   themed; a shadcn `Button` linking home. Centered, mobile-first.

**Verify**

- Visiting an unknown route renders the custom page (not the Next default).
- Renders in `en` and `fr`; no hardcoded strings; both themes OK.

**Commit**

```
feat: add localized not-found page
```

---

## Commit 4 — Error boundaries

**Time:** one day · **Complexity:** 3/5

**Steps**

1. Add `error.*` keys (title, description, **"Try again"** CTA — user-facing wording,
   not developer "Retry") to `en`/`fr`.
2. `src/app/error.tsx` (**Client Component**, `"use client"`) — receives
   `{ error, reset }`; localized + themed; a `Button` calling `reset()`. Logs on
   mount via `useEffect(() => logger.error(error), [error])`. **Never** renders
   `error.message`/stack to the user (principles/security — no internal details).
3. `src/app/global-error.tsx` (**Client Component**) — renders its own
   `<html><body>` with an inline-styled neutral fallback + a reload button; logs via
   `logger.error`. English-only by design (outside i18n/theme providers — documented
   above).

**Verify**

- Throwing in a page renders `error.tsx` fallback; **Retry** recovers.
- No stack trace or raw message shown to the user; error appears in the console.
- `en`/`fr` both render; both themes OK.

**Commit**

```
feat: add root and global error boundaries
```

---

## Commit 5 — Health endpoint

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Stand up the infra data-access layer `src/server/db/` (see
   [ADR-012](../../adr/012-data-access-layer.md)): `prisma.ts` (singleton, moved from
   `lib`, `server-only`), `result.ts` (`Result` + helpers), `errors.ts` (`DbError` +
   `fromPrismaError`), `types.ts` (`Db`), `transaction.ts` (`withTransaction`),
   `health.ts` (`checkConnection(db)` → `Result<void>`, raw `SELECT 1`), and
   `index.ts` exposing a bound `checkDatabaseConnection = checkConnection(prisma)`.
2. `src/app/api/health/route.ts` — `export const runtime = "nodejs"` and
   `export const dynamic = "force-dynamic"`. Imports `checkDatabaseConnection` from
   `@/server/db` — **no Prisma import**.
3. Source `version` from `package.json` `version` (build-time import — not env, not a
   domain concern). Compute `timestamp` per request (`new Date().toISOString()`).
4. `GET` handler: `const result = await checkDatabaseConnection()` — **raw ping only,
   never a domain model** (survives all future migrations).
   - `result.ok` → `200` `{ status: "ok", database: "connected", version, timestamp }`
   - otherwise → `logger.error(result.error.cause)`, `503`
     `{ status: "degraded", database: "unreachable", version, timestamp }`. Do **not**
     include the DB error in the body.
5. Set `Cache-Control: no-store` on both responses.

**Verify**

- `curl localhost:3000/api/health` → `200` + `"connected"` with DB up.
- With `DATABASE_URL` pointed at an unreachable host → `503` + `"unreachable"`, no
  stack trace, app shell still serves other routes.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build` pass.

**Commit**

```
feat: add health endpoint with DB connectivity check
```

---

## Test Requirements

The following automated tests must exist once **R9 (Testing Harness)** is
implemented. R6 ships the code; these tests are authored in R9 (Vitest + Playwright
not yet configured at R6).

### Unit

- `error.tsx` renders the fallback and invokes `reset()`.
- `global-error.tsx` renders the global fallback.

### Integration

- `/api/health` returns `200` (with `version` + `timestamp`) when the DB is reachable.
- `/api/health` returns `503` when the DB check fails; body leaks no DB error.

### E2E

- Unknown route renders the custom 404 page.
- Error boundary renders and recovery ("Try again") works.
- Loading skeleton is displayed during route loading.

---

## Definition of Done for R6

- [x] `loading.tsx` renders a themed skeleton; `Skeleton` primitive reusable from
      `src/shared/components/ui`. _(`bg-muted` token defined in both themes; `/dev`
      gallery entry added for eyeball.)_
- [x] `not-found.tsx` renders for unknown routes; localized (`en`/`fr`), themed, no
      hardcoded strings.
- [x] `error.tsx` renders a themed, localized fallback; **"Try again"** (`reset`)
      works; no internal error detail leaks to the user; error is logged via `logger`.
- [x] `global-error.tsx` catches root-layout errors (neutral inline English fallback,
      documented i18n/theme limitation — renders outside the providers).
- [x] `GET /api/health` → `200` (DB ok) / `503` (DB unreachable); both bodies carry
      `version` + ISO `timestamp`; raw `SELECT 1` only (no domain model); no auth; no
      DB error leaked in body; `no-store`. _(Both paths tested against a live and an
      unreachable DB.)_
- [x] `loading` / `not-found` / `error` use semantic tokens only; `global-error` uses
      an inline neutral fallback by design (outside providers). _(Tokens defined for
      both themes; final visual eyeball at `/dev` is the manual step.)_
- [x] `logger` seam in `src/lib/logger.ts`; all R6 logging goes through it (raw
      `console.*` banned by ESLint `no-console`); R8 replaces the impl behind the same
      interface.
- [x] Data access confined to `src/server/db` (ADR-012): Prisma singleton moved from
      `lib`; `/api/health` imports no Prisma (calls `checkDatabaseConnection`).
- [x] ESLint boundaries enforced (Prisma confinement + layer graph via
      `eslint-plugin-boundaries`); both verified to fire.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build` pass.

> **Next:** R7 — Feature flags (`FeatureFlagService`, ADR-009).
