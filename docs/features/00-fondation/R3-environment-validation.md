# FT-000 · R3 — Environment Validation

**Parent:** [00-foundation.md](00-foundation.md) → Requirement R3
**Depends on:** R1 (scaffold)
**Goal:** every env var is parsed and validated with Zod at boot. Invalid/missing
config fails fast with a clear message — never a runtime crash deep in a request.

> **Branch:** `chore/ft-000-r3-env` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

---

## Design

- **One source of truth:** `src/config/env.ts` parses `process.env` with Zod and
  exports a typed, frozen `env`. Nothing else reads `process.env` directly
  (principles §5, architecture §16).
- **Server vs client split:** server-only secrets must never reach the client.
  Client-exposed values use the `NEXT_PUBLIC_` prefix and are validated separately.
- **Fail fast:** on a parse failure, throw at module load with the list of offending
  vars — so the app refuses to boot rather than misbehaving later.
- **Forward-compatible:** later features (Stripe, Resend, R2) extend the schema;
  vars they own are added when those features land. Auth vars are declared now but
  optional until FT-010.

> **Optional dependency note:** `@t3-oss/env-nextjs` automates the server/client
> boundary on top of Zod. We do it by hand here to avoid a dependency (CLAUDE.md:
> avoid unnecessary deps). Revisit if the manual split becomes error-prone.

---

## Commit 1 — Install Zod + env schema

**Time:** one day · **Complexity:** 2/5

**Steps**

1. Install Zod (also used later by every validator — architecture §11):
   ```bash
   pnpm add zod
   ```
2. Create two modules (a `server-only` module cannot also export client values, so
   the server/client schemas live in separate files):
   - `src/config/env.ts` — **server** schema; `import "server-only"` guard; parses
     `process.env`; throws on failure; exports a frozen typed `env`.
   - `src/config/env.client.ts` — **client** schema for `NEXT_PUBLIC_*`; no guard
     (isomorphic); references each `process.env.NEXT_PUBLIC_…` literal so Next inlines
     it; exports a frozen typed `clientEnv`.
   - Requires the `server-only` package (`pnpm add server-only`).
   - Zod 4: use `z.url()` / `z.enum()` (not the deprecated `z.string().url()`).
3. Schema for R3 (later FTs extend):

   ```text
   # server
   NODE_ENV            enum(development, test, production)  default development
   DATABASE_URL        url / non-empty string              required (Neon, ADR-005)
   BETTER_AUTH_SECRET  string                               optional until FT-010
   BETTER_AUTH_URL     url                                  optional until FT-010

   # client (NEXT_PUBLIC_)
   NEXT_PUBLIC_APP_URL url                                  required
   ```

**Verify**

- `pnpm typecheck` passes; `env.DATABASE_URL` is typed as `string`.
- Temporarily unsetting `DATABASE_URL` makes the app throw at boot with a message
  naming the missing var (then restore it).

**Commit**

```
feat: add Zod-validated environment config
```

---

## Commit 2 — `.env.example` and local `.env`

**Time:** half-day · **Complexity:** 1/5

**Steps**

1. Add `.env.example` documenting every var (no secrets), mirroring the schema:
   ```text
   NODE_ENV=development
   DATABASE_URL=postgresql://...        # Neon connection string (ADR-005)
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   # BETTER_AUTH_SECRET=                # set in FT-010
   # BETTER_AUTH_URL=                   # set in FT-010
   ```
2. `.gitignore`: the scaffold's `.env*` rule **also ignores `.env.example`** — add a
   negation so the example is tracked while real env files stay ignored:
   ```text
   .env*
   !.env.example
   ```
   `.env.example` is the only env file committed.
3. Create a local `.env` (gitignored) with the real Neon `DATABASE_URL` and
   `NEXT_PUBLIC_APP_URL=http://localhost:3000`.

**Verify**

- `pnpm dev` boots with the local `.env`; `git status` shows `.env` is **not** tracked.
- `.env.example` is committed.

**Commit**

```
chore: add .env.example and document env vars
```

---

## Commit 3 — Forbid raw `process.env` (lint guard)

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Add an ESLint rule banning `process.env` access outside `src/config/env.ts`
   (so the single-source-of-truth rule is enforced, not just documented):
   ```js
   // eslint.config.mjs — in rules
   "no-restricted-properties": ["error", {
     "object": "process",
     "property": "env",
     "message": "Import the typed `env` from @/config/env instead of process.env."
   }]
   ```
2. Override the rule to allow it inside `src/config/env.ts` only.

**Verify**

- `pnpm lint` flags a `process.env.X` used anywhere outside `config/env.ts`.
- `config/env.ts` itself lints clean.

**Commit**

```
chore: forbid raw process.env outside config/env
```

---

## Definition of Done for R3

- [x] `src/config/env.ts` (+ `env.client.ts`) validate env with Zod and export typed `env`/`clientEnv`.
- [~] Missing/invalid var → descriptive boot-time throw. _Logic in place; first exercised at R4 when `env` is actually imported (nothing imports it yet)._
- [x] Server secrets cannot be imported into client code (`server-only` guard on `env.ts`).
- [x] `.env.example` documents every var; real `.env` is gitignored (`!.env.example` negation) and untracked.
- [x] `process.env` is lint-forbidden outside `config/env*` (verified with a probe).
- [x] `pnpm typecheck`, `pnpm lint` pass. `pnpm build` unaffected (env not yet imported).

> Local `.env` with the real Neon `DATABASE_URL` is created by the developer (not
> committed) — needed before R4.

> **Next:** R4 — Data layer (Prisma singleton + Neon connection + stub migration).
> R4 consumes `env.DATABASE_URL` from this module.
> </content>
