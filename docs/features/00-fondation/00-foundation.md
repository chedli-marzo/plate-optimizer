# FT-000 — Foundation & Platform Setup

**Status:** Complete (implementation) — 2026-07-01; pending final commits/merge
**Depends on:** —
**Core modules:** app, shared, config, lib, server
**Last Updated:** 2026-07-01

> The platform every later feature sits on. No business logic and no user-facing
> feature — this delivers structure, providers, safety rails, and quality gates.
> See `docs/features/main.md` FT-000 and `docs/architecture-design.md` §1.

---

## Requirements

### R1 — Project scaffold & structure

- Next.js 16 (App Router), React, TypeScript **strict** (ADR-001).
- Folder structure per architecture-design §1: `src/{app,modules,shared,lib,config,types}`,
  `prisma/`, `messages/`, `tests/`.
- Package manager: **pnpm 10+**. Node 22+ (dev machine: Node 24, pnpm 10).

### R2 — Tooling & quality gates

- ESLint (flat config) + Prettier; no rule disabled without justification.
- Husky + lint-staged pre-commit: typecheck + lint + format on staged files.
- `git init` (Husky requires a repo). `.gitignore` covers `.env*`, `node_modules`,
  `.next`, coverage.
- CI pipeline: install → typecheck → lint → test → build, blocking on failure.

### R3 — Environment validation

- `config/env.ts` parses `process.env` with Zod at boot; **fail fast** with a clear
  message listing missing/invalid vars (principles §5, architecture §16).
- Typed `env` export — no raw `process.env` access anywhere else.
- `.env.example` documents every required var. Initial set (later FTs extend):

  ```text
  DATABASE_URL          # Neon connection string (ADR-005)
  NEXT_PUBLIC_APP_URL   # public base URL of the app
  BETTER_AUTH_SECRET    # reserved for FT-010 (Better Auth)
  BETTER_AUTH_URL       # reserved for FT-010
  ```

  Auth vars are declared now but only consumed in FT-010; mark them optional in the
  schema until then so FT-000 boots without them.

### R4 — Data layer (Neon)

- Prisma initialized; `lib/prisma.ts` singleton (no multiple clients in dev HMR).
- `DATABASE_URL` points at **Neon** (ADR-005) — provided by user.
- Minimal schema stub sufficient to prove `prisma migrate dev` and a live query
  (full domain schema arrives with its owning features).
- Prisma access is centralized in `lib/prisma.ts`. Future features must access the
  database through repositories/services rather than importing Prisma directly into
  UI or route handlers. (No repositories exist yet at FT-000.)

> **Implemented (ADR-012):** the singleton and all data-access infra moved to
> **`src/server/db/`** (`prisma.ts`, `result.ts`, `errors.ts`, `types.ts`,
> `transaction.ts`, `health.ts`) — server-only. Feature repositories/services live in
> `src/modules/<feature>/`; the flow is API/Action → service → repository → prisma,
> enforced by ESLint. See [architecture-design §1.1](../../architecture-design.md).

### R4.5 — UI Foundation (design system)

- Document the application's design language **before** initializing shadcn/ui:
  colors (semantic roles), typography, spacing scale, radius, elevation, component
  rules, icons, breakpoints, motion, accessibility.
- Lives in [`docs/design-system.md`](../../design-system.md) — the reference for all
  future UI (humans and AI assistants), keeping spacing/color/typography/interaction
  consistent without a full design-system overhead.
- Workflow: **define UI foundation → init shadcn/ui to those conventions → build
  shared components → implement features.**

### R5 — App shell & providers

Root layout wires all global providers (built to `docs/design-system.md`):

- **Theme** — dark-mode-first via semantic tokens; toggle + persistence (principles §4).
- **i18n** — next-intl, `en` + `fr` catalogs, locale resolution (principles §3).
- **TanStack Query** — configured with sensible defaults (`staleTime`, retry policy)
  and Devtools enabled only in development.
- **Toaster** — **Sonner** configured globally for app-wide notifications.
- **Global Modal/Dialog provider** — single imperative dialog/confirm host.
- shadcn/ui initialized (Radix-based, accessible primitives).

### R6 — Platform routes & states

- `app/error.tsx` — root error boundary; localized, themed fallback; logs to `logger`.
- `app/not-found.tsx` — localized, themed 404.
- `app/loading.tsx` + shared skeleton primitives.
- `GET /api/health` — app status + DB connectivity (raw `SELECT 1`, **never a domain
  model** — survives all future migrations); no auth; used by uptime checks and
  deploy gating. Defined response shapes:

  ```jsonc
  // 200 OK
  { "status": "ok", "database": "connected", "version": "<x.y.z>", "timestamp": "<ISO-8601>" }

  // 503 Service Unavailable
  { "status": "degraded", "database": "unreachable", "version": "<x.y.z>", "timestamp": "<ISO-8601>" }
  ```

### R7 — Feature flags (ADR-009)

- `lib/flags.ts` — typed, config-driven flags accessed via a `FeatureFlagService`
  abstraction (so a hosted provider can replace it later without touching callers).
- Seed flags (all default **off**), canonical list referenced by every later FT:
  - `accurateNesting` — experimental polygon nesting (FT-060)
  - `aiPdfParsing` — future AI-assisted drawing extraction (roadmap)
  - `dxfExport` — future DXF export (roadmap)

### R8 — Logging

- `lib/logger.ts` — structured logger supporting **request-ID correlation** and
  **secret redaction**; never logs secrets (architecture §17).

> **Implemented (ADR-013):** dual logger across runtime boundaries — `src/lib/logger.ts`
> (client/edge, dependency-free, owns the single `redact()`) + `src/server/observability/logger.ts`
> (Pino, server-only). Request-ID correlation via `AsyncLocalStorage` + `src/proxy.ts`
> (Next 16's renamed middleware) + `withRequestContext`.

### R9 — Testing harness

- **Vitest** configured for unit/integration (services, utils, validators).
- **Playwright** configured for e2e (smoke test only at this stage).

### Optional

- **Command palette** (cmd-k) — scaffold the component + provider wiring; full
  actions deferred. Mark optional; drop if it adds scope.

---

## Acceptance Criteria

- [x] `pnpm install` succeeds on a clean clone.
- [x] `pnpm dev` boots the app with no console errors.
- [x] `pnpm build` (production build) succeeds with no app-configuration warnings.
- [x] `pnpm typecheck` passes under strict mode (no `any`).
- [x] `pnpm lint` and format check pass with zero errors/warnings.
- [x] Pre-commit hook blocks a commit that fails typecheck/lint.
- [x] Missing/invalid env vars cause an immediate, descriptive boot failure (not a
      runtime crash deep in a request). _(covered by `env.test.ts`)_
- [ ] `prisma migrate dev` applies the stub migration against Neon; a live query
      returns successfully. _**Deferred to FT-010** — schema is an empty stub at
      FT-000, so there is nothing to migrate yet; the first real migration (and the
      `DIRECT_URL` decision for Neon) lands with Authentication._
- [x] `GET /api/health` returns 200 with app+DB ok; returns 503 when DB is
      unreachable. _(verified live + `route.test.ts`)_
- [x] Theme toggle switches light/dark and persists across reload; no hardcoded
      colors in shell components.
- [x] Locale switch renders `en` and `fr`; no hardcoded user-facing strings in the
      shell.
- [x] Root error boundary renders a themed, localized fallback on a thrown error.
      _(+ `global-error.tsx` for root-layout errors; `error.test.tsx`)_
- [x] `not-found.tsx` renders for an unknown route. _(unit + e2e)_
- [x] A flag read through `FeatureFlagService` returns the configured value and is
      type-checked.
- [x] CI pipeline runs typecheck + lint + test + build and fails the job on any
      error.
- [x] `pnpm test` (Vitest) and `pnpm e2e` (Playwright smoke) both pass. _(34 unit +
      4 e2e)_

---

## Edge Cases

- **Missing `DATABASE_URL`** → env validation fails at boot with a named-var message,
  before any DB call.
- **Neon cold start / unreachable DB** → `/api/health` returns 503 (not a 500 stack
  trace); app shell still renders non-DB pages.
- **Prisma client duplicated under HMR** → singleton guard prevents connection
  exhaustion in dev.
- **Unsupported / missing locale** → falls back to default (`en`) instead of crashing.
- **No system theme / first visit** → defaults to dark (dark-mode-first) without a
  flash of wrong theme (FOUC handled).
- **Secret-bearing error** → logger redacts; error boundary never shows internal
  details to the user.
- **`create-next-app` into a non-empty dir** → existing `docs/`, `CLAUDE.md`, etc.
  must be preserved (scaffold must not clobber them).
- **Invalid flag key** → typed access makes it a compile error, not a silent
  `undefined`.

---

## Tests

### Unit (Vitest)

- `config/env` — valid env parses; missing/invalid var throws with the right message.
- `FeatureFlagService` — returns configured values; unknown key is a type error
  (compile-time, asserted via type test).
- `logger` — redacts configured secret fields.

### Integration (Vitest)

- `/api/health` handler — 200 when DB reachable (mocked ok), 503 when the DB check
  throws.
- Prisma singleton — repeated import yields one client instance.

### E2E (Playwright — smoke)

- App boots; home route renders.
- Theme toggle switches and persists across reload.
- Locale switch changes visible copy (`en` ↔ `fr`).
- Unknown route renders the custom not-found page.

### Manual / CI verification

- Pre-commit hook blocks a deliberately-broken commit.
- CI fails on an introduced type error.

---

## Build Order (execution sequence)

1. `create-next-app` (Next 16, TS, Tailwind, App Router, ESLint) — preserve docs;
   `git init`.
2. Prettier + Husky + lint-staged + `.gitignore`.
3. Folder structure (`modules/`, `shared/`, `lib/`, `config/`, `messages/`, `tests/`).
4. `config/env.ts` (Zod) + `.env.example`; wire Neon `DATABASE_URL`.
5. `lib/`: `prisma.ts`, `logger.ts`, `flags.ts` (+ `FeatureFlagService`).
6. Prisma init + stub schema + first migration against Neon.
7. shadcn/ui init; root layout providers (theme, i18n, query, toaster, modal).
8. `error.tsx`, `not-found.tsx`, `loading.tsx` + skeletons; `/api/health`.
9. next-intl `en`/`fr` catalogs + locale wiring.
10. Vitest + Playwright config + smoke tests.
11. CI workflow (typecheck, lint, test, build).
12. (Optional) command palette scaffold.

---

## Exit Criteria

Project boots, DB connects (Neon), CI passes, theme switching works, i18n
infrastructure is functional, all shared providers configured — and the repo is in a
deployable state ready for FT-010 (Authentication) to build on.

---

## Definition of Done

This feature follows `docs/definition-of-done.md`. Items below are scoped to a
no-UI-feature foundation:

- [x] TypeScript compiles (strict, no `any`)
- [x] ESLint passes
- [x] No duplicated code
- [~] Responsive UI — shell layout works mobile-first (no feature UI yet). _Base shell
  uses semantic tokens + mobile-first; full responsive validation **deferred to
  FT-020** (the feature that introduces the dashboard shell/nav)._
- [x] Dark mode support — theme system in place, verified both themes
- [x] i18n support — next-intl wired, `en`/`fr`, no hardcoded shell strings
- [x] Error handling — root error boundary (+ `global-error`) + typed env failures + logger
- [x] Loading states — `loading.tsx` + `Skeleton` primitive exist
- [x] Empty states — _N/A at foundation (no collections yet)_
- [x] Unit tests — env, flags, health, logger, redaction, `Result`, request-context covered
- [x] Documentation updated — this file, per-R docs, ADR-012/013, architecture-design §1/§1.1

### Architecture gates

- [x] No business logic in UI
- [x] No Prisma access outside `src/server/db` (ADR-012 — moved from `lib/`;
      repositories/services access it; enforced by ESLint `no-restricted-imports` +
      `eslint-plugin-boundaries`)
- [x] Env validated before use; no raw `process.env` elsewhere (ESLint-enforced)
- [x] Providers/structure match architecture-design §1 (+ §1.1 layering)

---

## Related

- `docs/features/main.md` — FT-000
- `docs/architecture-design.md` §1 (structure), §2 (schema)
- `docs/tech-stack.md`, `docs/principles.md`, `docs/definition-of-done.md`
- ADR-001, ADR-002, ADR-005 (Neon), ADR-009 (flags)
</content>
