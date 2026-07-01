# FT-010 · R1 — Auth Env, Better Auth Install & DB Schema (first migration)

**Parent:** [01-authentication.md](01-authentication.md) → Requirement R1
**Depends on:** FT-000 (env, `src/server/db`, Prisma 7 + Neon, testing/CI)
**Goal:** the auth foundation — required auth/email env, a `DIRECT_URL` for
migrations, Better Auth installed with a minimal server instance, its Prisma tables
generated, and the **first real migration** applied to Neon.

> **Branch:** `feat/ft-010-r1-auth-schema` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

> ⚠️ **Verify against current Better Auth docs when implementing.** Better Auth's API
> (adapter options, CLI `generate`, config keys) changes between versions — pin the
> installed version and follow its docs rather than these step names verbatim.

---

## Design

- **Two Neon URLs (ADR-005):** `DATABASE_URL` stays the **pooled** endpoint (runtime);
  add **`DIRECT_URL`** = the **unpooled** endpoint for **migrations/DDL** (pooled
  PgBouncer can't reliably run migrations). `DIRECT_URL` is a **migration-time** var
  used by the Prisma CLI (`prisma.config.ts` / datasource `directUrl`), **not** read by
  the app at runtime — so it lives in `prisma.config.ts` + `.env.example`, not the
  runtime `env.ts` schema.
- **Auth secrets become required.** `BETTER_AUTH_SECRET` + `BETTER_AUTH_URL` were
  reserved-optional in FT-000; R1 makes them **required** in `env.ts`. Add Resend vars
  (`RESEND_API_KEY`, `EMAIL_FROM`) now (consumed in R4) — optional until R4 to avoid
  blocking boot, or required now if the key is available. **Ripple effect:** anything
  that boots `env.ts` without these will now fail — update **`.env`**, the Vitest
  **`test.env`** (`vitest.config.ts`), and the **CI** env blocks (`.github/workflows/ci.yml`).
- **Schema generation needs an auth instance.** Better Auth's CLI generates the Prisma
  models _from_ your auth config, so R1 creates a **minimal** `src/server/auth/auth.ts`
  (Prisma adapter + email/password) — just enough to generate. **R2 expands it**
  (verification required, session/cookie config, hooks, rate limit).
- **Tables:** Better Auth's standard set — `user`, `session`, `account`,
  `verification`. Placed in `prisma/schema.prisma`; migration named `init_auth`.

---

## Commit 1 — Auth/email env + `DIRECT_URL`

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/config/env.ts` — make `BETTER_AUTH_SECRET` (min 1) and `BETTER_AUTH_URL`
   (`z.url()`) **required**; add `RESEND_API_KEY` + `EMAIL_FROM` (optional until R4).
   Do **not** add `DIRECT_URL` here (migration-time only).
2. `prisma.config.ts` — point the **CLI** datasource at `DIRECT_URL` with a fallback:
   `url: process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"]`. (Prisma 7 keeps the
   CLI connection in `prisma.config.ts`, not a schema `directUrl` — the schema
   datasource has no `url`. Runtime is unaffected; it uses the pg adapter on the pooled
   `DATABASE_URL` in `src/server/db`.)
3. `.env.example` — document `DIRECT_URL`, `BETTER_AUTH_SECRET`
   (`openssl rand -base64 32`), `BETTER_AUTH_URL`, `RESEND_API_KEY`, `EMAIL_FROM`.
4. **Unblock boot/tests/CI** for the newly-required vars:
   - `.env` — real values (user provides `DIRECT_URL` + a generated secret).
   - `vitest.config.ts` `test.env` — add `BETTER_AUTH_SECRET` + `BETTER_AUTH_URL` dummies.
   - `.github/workflows/ci.yml` — add the two to the build + e2e env blocks (dummy
     fallbacks, mirroring the existing `DATABASE_URL`/`NEXT_PUBLIC_APP_URL` pattern).

**Verify**

- `pnpm test` (env test still green), `pnpm typecheck`, `pnpm lint`, `pnpm build` pass
  with the new required vars present.

**Commit**

```
feat: require auth env vars and add DIRECT_URL for migrations
```

---

## Commit 2 — Install Better Auth + minimal instance + generate schema

**Time:** one day · **Complexity:** 3/5

**Steps**

1. `pnpm add better-auth` (installed `better-auth@1.6.23`).
2. `src/server/auth/auth.ts` (**`server-only`**) — **minimal** instance: Better Auth
   with the **Prisma adapter** over the `src/server/db` client (imported from the
   `@/server/db` barrel, not the ESLint-banned `/prisma` path), provider `postgresql`,
   `emailAndPassword` enabled, `secret`/`baseURL` from `env`. (Full config —
   verification required, session/cookie, hooks, rate limit — is R2.)
3. **Hand-author** the `User` / `Session` / `Account` / `Verification` models in
   `prisma/schema.prisma` from Better Auth's documented core schema (email/password),
   with FK cascades + indexes. **Not the CLI:** `npx auth generate` _executes_ the auth
   config, which imports our `server-only` Prisma singleton — `server-only` throws in
   the CLI's plain-Node context. Also the CLI only auto-detects `auth.ts` in `./`,
   `./lib`, `./utils`, `src/…` (not `src/server/auth`). Hand-authoring is deterministic
   and avoids both. Field names must match Better Auth exactly (don't rename).
4. `pnpm db:generate` (Prisma client) so `@/generated/prisma` has the new models.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass; the generated client exposes the
  auth models; `auth.ts` is server-only (no client bundle import).

**Commit**

```
feat: install Better Auth and generate auth schema
```

---

## Commit 3 — First migration against Neon

**Time:** half-day · **Complexity:** 2/5

**Steps**

0. (Housekeeping) Split the schema into a **multi-file** folder: `prisma/schema/`
   holds `schema.prisma` (generator+datasource, `output = "../../src/generated/prisma"`)
   and `auth.prisma` (models). Point `prisma.config.ts` at `schema: "prisma/schema"`.
1. Run `NODE_ENV=development pnpm db:migrate --name init_auth` (CLI connects via
   `DIRECT_URL`). Commit the generated `prisma/migrations/**` (tracked, not ignored).
2. Confirm the tables exist + a live query returns.
3. Ensure `/api/health` returns `200` ("connected") against the migrated DB.

> **⚠️ Gotcha found & fixed:** the runtime pooled `DATABASE_URL` and the migration
> `DIRECT_URL` **must be the same Neon database**. Here `DATABASE_URL` initially pointed
> at a **stale endpoint** (`ep-super-butterfly`) whose password no longer matched, while
> `DIRECT_URL` was the live DB (`ep-polished-cell`) — so migrations succeeded but
> runtime auth failed. Fixed by setting `DATABASE_URL` to the **pooled** host of the
> same DB (direct host + `-pooler`). Neon: pooled host = direct host with `-pooler`
> inserted before the first dot.

**Verify**

- Migration applies cleanly on Neon via `DIRECT_URL`; a live query succeeds.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Commit**

```
feat: apply initial auth schema migration
```

---

## Test Requirements

Authored under R11 / the R9 harness (Vitest + Playwright). For R1:

### Unit

- `env` — `BETTER_AUTH_SECRET` / `BETTER_AUTH_URL` are now **required**: valid parses;
  missing throws a descriptive error (extend `env.test.ts`).

### Integration

- Prisma client exposes the auth models (`user`/`session`/`account`/`verification`);
  a `prisma.user` query compiles and runs against a test/migrated DB (or is mocked
  where a live DB isn't available in CI).

_No e2e at R1 (no auth flows yet) — those arrive R5–R8._

---

## Definition of Done for R1

- [x] `BETTER_AUTH_SECRET` + `BETTER_AUTH_URL` required in `env.ts`; `RESEND_*` added
      (optional); `.env.example` documents all + `DIRECT_URL`. _(Commit 1)_
- [x] `DIRECT_URL` wired for migrations via `prisma.config.ts` (pooled `DATABASE_URL`
      unchanged for runtime). _(Commit 1)_
- [x] Vitest `test.env` + CI env (build + e2e) updated so boot/tests/build don't break
      on the new required vars. _(Commit 1)_
- [x] `env.test.ts` covers the new required var (`BETTER_AUTH_SECRET`). _(Commit 1)_
- [x] Better Auth installed (`better-auth@1.6.23`); minimal server-only instance
      exists. _(Commit 2)_
- [x] `User`/`Session`/`Account`/`Verification` in `schema.prisma`; generated client
      updated. _(Commit 2 — hand-authored, not CLI; see step 3)_
- [x] `init_auth` migration applied to Neon via `DIRECT_URL`; live query succeeds
      (`User` table reachable, `/api/health` → 200 connected). _(Commit 3)_
- [x] Schema split into multi-file `prisma/schema/`; runtime + migration point at the
      same Neon DB (stale `DATABASE_URL` endpoint fixed). _(Commit 3)_
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.
      _(35 tests green)_

**Status: R1 COMPLETE (2026-07-01).** Pending user commits.

> **Next:** R2 — expand the Better Auth instance (verification required, session/cookie
> config, hooks) + mount the `[...all]` route handler.
