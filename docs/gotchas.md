# Gotchas & Troubleshooting

**Last Updated:** 2026-07-01

> A living log of non-obvious problems hit during development, with the root cause and
> the fix — so nobody re-debugs them. Add an entry whenever something costs more than a
> few minutes to figure out. Newest first.

---

## G-002 — Neon: runtime `DATABASE_URL` and migration `DIRECT_URL` pointed at different databases

**Where:** FT-010 · R1 (first migration).

**Symptom**

- `prisma migrate dev` succeeded and created tables.
- But a runtime query (and a raw `pg` connect) against `DATABASE_URL` failed with
  `password authentication failed for user 'neondb_owner'` — even after stripping
  `channel_binding=require`, so it was **not** an SSL/channel-binding issue.

**Root cause**

- `DATABASE_URL` (pooled, runtime) and `DIRECT_URL` (unpooled, migrations) were **two
  different Neon endpoints**: `ep-super-butterfly-…-pooler` vs `ep-polished-cell-…`.
  The migration ran on `DIRECT_URL`'s database; runtime tried a stale endpoint whose
  password no longer matched. So the schema existed in one DB while the app talked to
  another.

**Fix**

- Point both at the **same** Neon database. Neon's **pooled host = the direct host with
  `-pooler` inserted before the first dot**:
  - direct: `ep-polished-cell-asb3upye.c-4.…neon.tech`
  - pooled: `ep-polished-cell-asb3upye-pooler.c-4.…neon.tech`
- We set `DATABASE_URL` to the pooled host of the live DB (`ep-polished-cell`).

**Prevention**

- When copying Neon URLs, derive `DATABASE_URL` from `DIRECT_URL` (same everything, add
  `-pooler`) rather than pasting two independently — they must match.
- **Also update the deployment secrets** (GitHub Actions / Vercel `DATABASE_URL`) — a
  stale value there fails the exact same way in CI/production.
- Quick check: `node --env-file=.env -e "const {Pool}=require('pg');new Pool({connectionString:process.env.DATABASE_URL}).query('select 1').then(()=>console.log('ok')).catch(e=>console.error(e.message))"`

---

## G-001 — Better Auth CLI can't generate against a `server-only` config

**Where:** FT-010 · R1 (auth schema).

**Symptom**

- Wanted to run `npx auth@latest generate` (Better Auth CLI) to emit the Prisma
  models, but the auth instance (`src/server/auth/auth.ts`) imports our Prisma
  singleton, which imports `server-only`.

**Root cause**

- The CLI **executes** the auth config in a plain Node process to read its schema.
  `server-only` **throws** when imported outside a React Server Component graph (no
  `react-server` export condition in the CLI), so loading the config crashes.
- Secondary: the CLI only auto-detects `auth.ts` in `./`, `./lib`, `./utils`, or under
  `src/` — **not** `src/server/auth/`, so it wouldn't find our config without `--config`
  anyway.

**Fix**

- **Hand-author** the Better Auth core models (`User` / `Session` / `Account` /
  `Verification`) in `prisma/schema/auth.prisma` from Better Auth's documented schema,
  then `prisma generate`. Deterministic, and it avoids running the server-only config in
  Node entirely. Field names must match Better Auth exactly (don't rename).

**Prevention**

- Treat the Better Auth CLI as optional. When the config is server-only, hand-author or
  generate from a throwaway CLI-only config that imports a plain client — but
  hand-authoring the stable core schema is simplest.

---

## Related

- `docs/features/01-authentication/R1-auth-env-schema.md` — where both were hit
- `docs/adr/012-data-access-layer.md` (server-only DB layer), ADR-005 (Neon), ADR-006
  (Better Auth)
