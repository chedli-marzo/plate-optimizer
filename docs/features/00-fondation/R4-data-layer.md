# FT-000 · R4 — Data Layer (Prisma + Neon)

**Parent:** [00-foundation.md](00-foundation.md) → Requirement R4
**Depends on:** R3 (`env.DATABASE_URL`)
**Goal:** a single, HMR-safe Prisma client connected to Neon, with migrations
working end-to-end. No domain models yet — just enough to prove connect + migrate +
live query. Per-feature models arrive with their features.

> **Branch:** `chore/ft-000-r4-data` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

---

## Design (Prisma 7)

This project is on **Prisma 7**, which changes the data layer materially vs older
guides:

- **No `url` in the datasource.** Prisma 7 removed `url`/`directUrl` from
  `schema.prisma`. The connection string lives in **`prisma.config.ts`** (for the
  CLI/Migrate) and is passed to the client via a **driver adapter** (for runtime).
- **Driver adapter, no Rust engine.** The runtime client connects through
  `@prisma/adapter-pg` (`PrismaPg`) using `pg`. The adapter is constructed with
  `env.DATABASE_URL` (validated, R3) — not raw `process.env`.
- **New generator + custom output.** `generator client { provider = "prisma-client";
output = "../src/generated/prisma" }`.Import PrismaClient from the generated output (e.g. @/generated/prisma/client via a TypeScript path alias), never from @prisma/client.
- **Generated client is gitignored** (`/src/generated/prisma`) and regenerated:
  ```text
  postinstall → prisma generate
  ```
  so CI/build always have a fresh client. **Developers must never manually commit
  generated client code.**
- **Single client (singleton):** one application-level PrismaClient instance, cached on
  `globalThis` outside production so HMR doesn't exhaust Neon connections.
- **CLI connection:** `prisma.config.ts` reads `process.env.DATABASE_URL` via
  `dotenv` (Prisma CLI runs outside Next, so it can't use the `server-only` `env`).
- **Repositories own access (later):** `lib/prisma.ts` is the only place the client
  is constructed; Business logic must not construct or import PrismaClient. Database access should be encapsulated in repositories or data-access services. (principles §10, architecture
  §10). No repositories at R4.
- **No throwaway models:** connectivity is proven with `SELECT 1` (`$queryRaw`); the
  initial migration just establishes the migrations table.
- **Packages:**
  - **Runtime:** `@prisma/client`, `@prisma/adapter-pg`, `pg`
  - **Development:** `prisma`, `dotenv`, `@types/pg`
  - `@types/pg` is required — `pg` 8 ships no bundled types (verified).
- **Schema changes go through Prisma Migrate only.** Never edit the database
  manually; every change is a migration so dev/preview/prod stay reproducible.
- **Transactions:** multi-step writes must use `prisma.$transaction()`, not
  application logic, for consistency (architecture: "transactions for related
  records").
- **Prisma Client is Node-runtime, server-only.**
  ```text
  Prisma Client → Node runtime only
  ```
  Never import it into Client Components, browser code, or the Edge runtime. (The
  `server-only` guard on `env` enforces the client boundary; Edge would require
  intentionally adopting `@prisma/adapter-neon`.)

> **Future option:** `@prisma/adapter-neon` — use only if Edge Runtime or serverless
> connection behavior requires it.

---

## Commit 1 — Install Prisma + initialize

**Time:** one day · **Complexity:** 3/5

**Steps**

1. Install runtime + adapter + CLI deps:
   ```bash
   pnpm add @prisma/client @prisma/adapter-pg pg
   pnpm add -D prisma @types/pg dotenv
   ```
2. `pnpm dlx prisma init` scaffolds `prisma/schema.prisma` and `prisma.config.ts`.
   Prisma 7 uses the new generator with a custom output:
   ```prisma
   generator client {
     provider = "prisma-client"
     output   = "../src/generated/prisma"
   }

   datasource db {
     provider = "postgresql"
   }
   ```
   No `url` in the datasource (Prisma 7).
3. `prisma.config.ts` (scaffolded) supplies the CLI/Migrate connection from env:
   ```ts
   import "dotenv/config"
   import { defineConfig } from "prisma/config"

   export default defineConfig({
     schema: "prisma/schema.prisma",
     migrations: { path: "prisma/migrations" },
     datasource: { url: process.env["DATABASE_URL"] },
   })
   ```
4. Add db scripts + `postinstall` (regenerates the gitignored client) to `package.json`:
   ```jsonc
   "db:generate": "prisma generate",
   "db:migrate": "prisma migrate dev",
   "db:deploy": "prisma migrate deploy",
   "db:studio": "prisma studio",
   "postinstall": "prisma generate"
   ```
5. Ignore the generated client in ESLint (`src/generated/**`) and Prettier
   (`src/generated`); confirm `.gitignore` has `/src/generated/prisma`.
6. `.env.example` already documents `DATABASE_URL` (add `DIRECT_URL` only if Neon
   needs a direct connection for migrations).

**Verify**

- `pnpm db:generate` generates the client into `src/generated/prisma`.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check` pass.

**Commit**

```
feat: add Prisma with PostgreSQL datasource
```

---

## Commit 2 — Prisma client singleton

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Create `src/lib/prisma.ts` — adapter-based client, routed through validated `env`:
   ```ts
   import { PrismaPg } from "@prisma/adapter-pg"

   import { env } from "@/config/env"
   import { PrismaClient } from "@/generated/prisma/client"

   const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient }

   const createPrismaClient = (): PrismaClient => {
     const adapter = new PrismaPg({ connectionString: env.DATABASE_URL })
     return new PrismaClient({ adapter, log: ["error", "warn"] })
   }

   export const prisma = globalForPrisma.prisma ?? createPrismaClient()

   if (env.NODE_ENV !== "production") globalForPrisma.prisma = prisma
   ```
   - `PrismaClient` is imported from the generated path (`@/generated/prisma/client`),
     not `@prisma/client`.
   - The `env` import carries `server-only`, so this module is server-only too.
   - Log `["error", "warn"]` only — never log queries/data (architecture §17).

**Verify**

- `pnpm typecheck` and `pnpm lint` pass.
- No `process.env` usage (the URL comes from `env`).

**Commit**

```
feat: add HMR-safe Prisma client singleton
```

---

## Commit 3 — Verify Neon connectivity

**Time:** half-day · **Complexity:** 2/5

> Needs network + the real Neon `DATABASE_URL` in your local `.env`. Run by the
> developer. **Done 2026-06-30.**

**Outcome:** with an empty schema (no models yet) there is **nothing to migrate**, so
no migration files are created. Connectivity is what we verify here; the **first real
migration lands at FT-010** (the `User` model), which starts the migration history.

**Steps**

1. Ensure local `.env` has the Neon `DATABASE_URL`.
2. Verify the database is reachable:
   ```bash
   pnpm dlx prisma migrate status
   # → "Database schema is up to date!" (no migrations yet — expected)
   ```
   (`pnpm db:migrate --name init` is a no-op while the schema has no models — Prisma
   reports nothing to migrate and creates no folder. Don't force an empty migration.)

**Verify**

- `prisma migrate status` connects to Neon and reports up to date. ✅

**Commit**

No artifact to commit (empty schema). First migration commit happens in FT-010.

> ⚠ **Pooled vs direct (unresolved, matters at FT-010).** The current `DATABASE_URL`
> is the Neon **pooled** (`-pooler`) endpoint. Pooled connections are right for the
> app **runtime**, but Neon's pooler can reject DDL during `prisma migrate`. Before
> FT-010's first real migration, add a **direct (unpooled)** Neon URL as `DIRECT_URL`
> and point `prisma.config.ts`/Migrate at it (runtime keeps pooled). Decide & wire
> this when FT-010 introduces the first model.

---

## Definition of Done for R4

- [x] `prisma/schema.prisma` has the Postgres datasource + generator; no stray models.
- [x] `src/lib/prisma.ts` exports a singleton using `env.DATABASE_URL`; HMR-safe.
- [x] `pnpm db:generate` works; client is generated to `src/generated/prisma`.
- [~] Migration: none yet — empty schema, nothing to migrate. First migration at FT-010.
- [x] Neon connectivity verified (`prisma migrate status` → up to date).
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm build` pass; no `process.env` outside config.
- [~] **Env boot-throw (R3)** — not yet exercised. Migrate uses `prisma.config.ts`
  (`process.env`), not `env.ts`. First triggered when the app imports `prisma`
  at runtime (R6 `/api/health`). Flip R3's `[~]` then.

> **Decision deferred to FT-010:** add a direct (unpooled) `DIRECT_URL` for Migrate
> (pooled `DATABASE_URL` is fine for runtime). See the Commit 3 warning above.

> **Next:** R5 — App shell & providers (theme, i18n, query, toaster, modal).
> </content>
