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

1. `pnpm add better-auth` (pin the version).
2. `src/server/auth/auth.ts` (**`server-only`**) — **minimal** instance for generation:
   Better Auth with the **Prisma adapter** over the `src/server/db` client, provider
   `postgresql`, `emailAndPassword` enabled, `secret`/`baseURL` from `env`. (Full
   config — verification required, session/cookie, hooks, rate limit — is R2.)
3. Generate the Prisma models from the auth config (Better Auth CLI, e.g.
   `pnpm dlx @better-auth/cli generate` — confirm the exact command for the installed
   version). Land `user` / `session` / `account` / `verification` in
   `prisma/schema.prisma`; review types/indexes; keep naming consistent with the repo.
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

**Blocked on:** the real **`DIRECT_URL`** (Neon unpooled) in `.env`.

**Steps**

1. Run `pnpm db:migrate --name init_auth` (uses `DIRECT_URL`). Commit the generated
   `prisma/migrations/**`.
2. Confirm the tables exist and a live query returns (e.g. reuse
   `checkDatabaseConnection` / a throwaway `prisma.user.count()` in a scratch script,
   removed after).
3. Ensure `/api/health` still returns `200` against the migrated DB.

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
- [ ] Better Auth installed; minimal server-only instance exists. _(Commit 2)_
- [ ] `user`/`session`/`account`/`verification` in `schema.prisma`; generated client
      updated. _(Commit 2)_
- [ ] `init_auth` migration applied to Neon via `DIRECT_URL`; live query succeeds.
      _(Commit 3 — blocked on real `DIRECT_URL`)_
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.
      _(Commit 1: 35 tests green)_

> **Next:** R2 — expand the Better Auth instance (verification required, session/cookie
> config, hooks) + mount the `[...all]` route handler.
