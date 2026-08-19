# FT-060 · R1 — `NestingJob` + `Sheet` Schema + Migration + Architecture Sync

**Parent:** [06-nesting-engine.md](06-nesting-engine.md) → Requirement R1
**Depends on:** FT-050 · R1 (the `nesting.prisma` file this extends + `RotationMode`), FT-020 · R1
(`Project` aggregate root + `cuid` id convention), FT-010 (`User` — the `createdBy` actor), FT-040 · R1
(the `DIRECT_URL` migration wiring **and the CI auto-migrate job** — both reused here for free).
**Goal:** the two result tables — `NestingJob` (immutable, cascade-child of `Project`, carrying the
structured `RunSnapshot` + metrics + the triggering actor) and `Sheet` (cascade-child of `NestingJob`,
placement **refs**) — plus the `NestingMode` + `NestingJobStatus` enums, the generated client +
`server/db` barrel updated, the migration applied to Neon, and `architecture-design.md` §2/§3 synced.
Pure data-layer; no strategy/service/API/UI yet (R2–R6).

> **Branch:** `feat/ft-060-r1-nesting-schema` — branched off the **feature branch**
> `feat/ft-060-nesting-engine` (two-level flow, `CONTRIBUTING.md`), **not** off `develop`. Merged
> **locally** into the feature branch when done (no per-R PR). Each section is **one commit**.
>
> **Commit messages:** C1 `feat(nesting): add NestingJob + Sheet models and nesting enums` ·
> C2 `feat(nesting): apply add_nesting_jobs migration and sync architecture docs`

> This is the project's **eighth** migration (`init_auth`, `add_rate_limit`, `add_projects`,
> `add_uploaded_files`, `add_parts`, `detected_part_handle_collation`, `add_nesting_parameters`, now
> `add_nesting_jobs`). It reuses the migration wiring unchanged and the CI `migrate` job (FT-040 · R1 ·
> C4) auto-applies it on merge to `main`. **No new dependency, no CI change** this round.

---

## Design

### Two tables map the parent doc's invariants onto the schema

The [parent § Domain Model](06-nesting-engine.md) locked **`NestingJob` + `Sheet`** so immutability +
snapshotting are schema-shaped:

- **`NestingJob` is a cascade-child of `Project`** (`onDelete: Cascade`) — deleting a project removes
  its jobs (→ their sheets). It is **immutable by convention** (one row per run; re-nesting inserts a
  new job) — there is no lock column; the invariant lives in `NestingService` (R3), not the schema.
- **`Sheet` is a cascade-child of `NestingJob`** (`onDelete: Cascade`), ordered by `index`.
- **`createdByUserId` is a nullable FK → `User` with `onDelete: SetNull`.** It records the **actor who
  triggered the run** (job history / audit), distinct from the project owner (forward-looking for
  teams, FT-100+). `SetNull` (not `Cascade`) so removing a user **keeps the job** (an immutable
  result must not vanish because its author left) — which forces the column **nullable**. Back-relation
  `nestingJobs NestingJob[]` on `User`.

### `snapshot` and `placements` are `Json` — structured + versioned, re-typed at the repo

- **`snapshot` is `Json`** holding the structured `RunSnapshot` (parent § `RunSnapshot`): `version` +
  `algorithmVersion` + `strategy` + `generatedAt` + `parameters` + `ordering` + **the part geometry
  once** (`parts[]`). The DB column is structurally opaque (`Prisma.JsonValue`); the **typed**
  `RunSnapshot` shape is reasserted at the repository boundary (R3) — flagged so no one treats the
  column as pre-typed. The `version` field is the envelope that lets the shape evolve **without a
  migration** (the FT-040 `Json`-versioning discipline).
- **`placements` is `Json`** holding `Placement[]` = `{ partId, x, y, rotation }` **refs** (geometry is
  on the job snapshot, not duplicated per placement — the parent's scaling decision). Re-typed at the
  repo boundary (R3). Governed by the same `RunSnapshot.version`.

### Metrics columns are nullable — the invariant is enforced in the service, not the DB

`utilization` / `wastePercent` / `sheetsRequired` / `estimatedWeight` / `estimatedCost` / `error` are
all nullable because **one `status` enum spans two outcomes**: `DONE` (metrics populated, `error` null;
`estimatedCost` null **iff** unpriced) vs `FAILED` (metrics null, `error` set). Prisma can't express
"nullable together with status", so — exactly like FT-040/050 range invariants — the **service
upholds it** (R3) and the repo view narrows it on read. **No DB `@default`** on any of these (the
service always writes them explicitly on `DONE`; leaves them null on `FAILED`). Documented so the
nullability reads as intentional, not sloppy.

### Enums — small fixed sets

- **`NestingMode` = `{ FAST }`** — only `FAST` in the MVP (a single-value enum is valid Prisma);
  `ACCURATE` (and later `AI`) are additive. `mode` has **no default** — the caller/strategy sets it.
- **`NestingJobStatus` = `{ PENDING, RUNNING, DONE, FAILED }`** — the full async lifecycle is modelled
  now (the arch shape) even though the **sync MVP writes only `DONE`/`FAILED`** (lifecycle invariant,
  parent doc); `PENDING`/`RUNNING` are reserved for the future Inngest path. No default (the service
  sets the terminal state).

### Indexes sized to the exact reads

- **`NestingJob`: `@@index([projectId, createdAt(sort: Desc)])`** — `listJobs(projectId)` is
  `WHERE projectId = ? ORDER BY createdAt DESC` (newest-first history), the FT-030/040 list pattern.
- **`Sheet`: `@@index([nestingJobId, index])`** — sheets read as a job's ordered set
  (`WHERE nestingJobId = ? ORDER BY index`). Serves filter + sort.
- `createdByUserId` gets Prisma's implicit FK index (enough for a future "jobs by actor" read; no
  composite until a measured query needs one — the FT-030 discipline).

### Placement, barrel, migration path — unchanged conventions

- **Extend `prisma/schema/nesting.prisma`** (the FT-050 file) with the two models + two enums. Edits to
  existing files: back-relations `nestingJobs NestingJob[]` on `Project` (`project.prisma`) and on
  `User` (`auth.prisma`).
- **`server/db` barrel re-exports (ADR-012)** — type-only: `NestingJob`, `Sheet`, `NestingMode`,
  `NestingJobStatus` from `@/generated/prisma`.
- **Migration path** — identical to FT-050 · R1 · C2: read-only diff
  (`prisma migrate diff --from-config-datasource --to-schema ./prisma/schema --script`), commit the
  SQL, apply with `pnpm db:deploy` (`DIRECT_URL`); confirm queryability + no drift. CI re-applies on
  merge to `main`.

---

## Commit 1 — `NestingJob` + `Sheet` models + `NestingMode` / `NestingJobStatus` enums + client + barrel

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Extend `prisma/schema/nesting.prisma`:

   ```prisma
   // ─── Nesting jobs (FT-060 · R1) ──────────────────────────────────────────────
   // Immutable result of one nesting run (see docs/features/06-nesting-engine/…). A run
   // inserts one NestingJob + its Sheets in one tx (R3); re-nesting inserts a NEW job —
   // never an in-place edit (immutability = one row per run, not a lock column).
   // `snapshot` is the structured, versioned RunSnapshot (parameters + strategy +
   // algorithmVersion + geometry ONCE); Sheet.placements are lightweight {partId,x,y,rotation}
   // refs into it. Both Json, re-typed at the repo boundary (R3). Metrics nullability spans
   // DONE (populated) vs FAILED (null) — the invariant is upheld in NestingService, not here.

   enum NestingMode {
     FAST // bounding-box rectangle packing (MVP). ACCURATE / AI added later.
   }

   enum NestingJobStatus {
     PENDING // reserved for the async (Inngest) path
     RUNNING // reserved for the async path
     DONE // sync MVP writes this or FAILED directly
     FAILED
   }

   model NestingJob {
     id              String           @id @default(cuid())
     projectId       String
     project         Project          @relation(fields: [projectId], references: [id], onDelete: Cascade)
     createdByUserId String? // the actor who triggered the run (audit); SetNull keeps the job if the user is removed
     createdBy       User?            @relation(fields: [createdByUserId], references: [id], onDelete: SetNull)
     mode            NestingMode
     status          NestingJobStatus
     snapshot        Json // structured RunSnapshot (params + strategy + algorithmVersion + geometry once) — re-typed in the repo
     utilization     Float? // DONE: populated · FAILED: null (invariant in the service)
     wastePercent    Float?
     sheetsRequired  Int?
     estimatedWeight Float?
     estimatedCost   Float? // null when pricePerSheet unset, even on DONE
     error           String? // user-safe NestingError code token (FAILED only)
     createdAt       DateTime         @default(now())

     sheets Sheet[]

     @@index([projectId, createdAt(sort: Desc)])
   }

   model Sheet {
     id           String     @id @default(cuid())
     nestingJobId String
     nestingJob   NestingJob @relation(fields: [nestingJobId], references: [id], onDelete: Cascade)
     index        Int // 0-based sheet number, stable order
     placements   Json // Placement[] = { partId, x, y, rotation } refs — geometry is on the job snapshot
     utilization  Float

     @@index([nestingJobId, index])
   }
   ```

2. `prisma/schema/project.prisma` — add `nestingJobs NestingJob[]` on `Project` (alongside
   `nestingParameters`).
3. `prisma/schema/auth.prisma` — add `nestingJobs NestingJob[]` on `User` (alongside `projects`).
4. `src/server/db/index.ts` — add the type-only re-exports (ADR-012):

   ```ts
   export type { NestingMode, NestingJobStatus } from "@/generated/prisma/enums"
   export type { NestingJob, Sheet } from "@/generated/prisma/client"
   ```

5. `pnpm db:generate`.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass; the client exposes `NestingJob`, `Sheet`,
  `NestingMode`, `NestingJobStatus`, re-exported from `@/server/db`. No runtime code references them
  yet, so the missing tables break nothing.

**Commit**

```
feat(nesting): add NestingJob + Sheet models and nesting enums
```

---

## Commit 2 — `add_nesting_jobs` migration against Neon + architecture-design §2/§3 sync

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Generate the migration (read-only diff, no shadow DB):
   `prisma migrate diff --from-config-datasource --to-schema ./prisma/schema --script` →
   `prisma/migrations/<timestamp>_add_nesting_jobs/migration.sql` (creates the two enums, both tables,
   the FKs — `Project`/`User`(SetNull)/`NestingJob` — and the two indexes). Commit `migrations/**`.
2. Apply to Neon: `pnpm db:deploy`. Confirm `prisma migrate status` up to date, both tables queryable
   (`prisma.nestingJob.findMany({ take: 1 })` + `prisma.sheet.findMany({ take: 1 })`), drift diff empty.
3. **Sync `docs/architecture-design.md`**: §2 — replace the sketched `NestingJob` (uuid, `params jsonb`)
   - `Sheet` with the shipped shape (cuid ids; `createdByUserId` SetNull; `snapshot` = structured
     `RunSnapshot` with geometry-once; `placements` = `{partId,x,y,rotation}` refs; the metrics +
     lifecycle invariants); the Relations line gains `Project 1—N NestingJob 1—N Sheet` +
     `User 1—N NestingJob`. §3 — reconcile the `NestingService` row (workflow owner + only writer; pure
     strategy/metrics) + note the `RectanglePackingStrategy` (bbox MaxRects/skyline-BL) MVP scope.

> **⚠️ Same-DB reminder:** the runtime pooled `DATABASE_URL` and the migration `DIRECT_URL` must be the
> same Neon database. Verify before/after.

**Verify**

- Migration applies cleanly; `migrate status` up to date; both tables reachable; no drift.
  `/api/health` still `200`. `pnpm typecheck`, `lint`, `format:check`, `build`, `test` pass.

**Commit**

```
feat(nesting): apply add_nesting_jobs migration and sync architecture docs
```

> **Apply-to-Neon is a live-DB action** — the SQL is committed first for review; the manual
> `db:deploy` runs with the user's go-ahead. CI re-applies idempotently on merge to `main`.

---

## Edge Cases (schema-level)

- **Project deleted** → cascade removes its `NestingJob`s (→ their `Sheet`s) and its
  `NestingParameters` — no orphans.
- **User (actor) deleted** → `createdByUserId` set null; the job **survives** (immutable history), with
  an unknown author. (In the single-owner MVP the actor is the owner, so a project delete usually
  removes the jobs first anyway — `SetNull` matters once teams land.)
- **`snapshot` / `placements` bad shape** → the schema can't guard `Json` structure; the repo re-types
  (R3) and the service is the only writer, so it only ever writes valid shapes. The `version` field is
  the read-time discriminator.
- **Enum drift** → `NestingMode`/`NestingJobStatus` values are fixed here; adding `ACCURATE`/`AI` (or
  relying on `PENDING`/`RUNNING`) is additive; renames are breaking (hence stable names now).
- **Metrics out of the DONE/FAILED invariant** → not DB-enforced; guaranteed by `NestingService` (R3).

---

## Test Requirements

### Unit

- _None specific to R1_ — the schema has no runtime logic and nothing imports the models yet (strategy
  R2, service R3 are where unit tests land).

### Integration

- Client exposes `NestingJob`/`Sheet`/`NestingMode`/`NestingJobStatus` (compiles; re-exported from
  `@/server/db`). A minimal `create`→`findUnique` round-trip against a **real migrated DB** (`NestingJob`
  needs a `Project`; `Sheet` needs a `NestingJob`; `createdByUserId` needs a `User` or null). **Deferred
  to R6 / where a migrated DB exists** — no PG harness (the FT-040/050 precedent); `Json` round-trip +
  cascade + SetNull are unit-proven with a mock `Db` at R3 and live-queryable here at C2.

### E2E

- _None at R1_ (no user-facing surface yet) — arrives R4–R6.

---

## Definition of Done for R1

- [ ] `nesting.prisma` adds `NestingJob` (cascade-child of `Project`; `createdByUserId` FK → `User`
      `SetNull`, nullable; `snapshot`/metrics/`error`; `(projectId, createdAt DESC)` index; `sheets`
      relation) + `Sheet` (cascade-child of `NestingJob`; `placements` Json; `(nestingJobId, index)`
      index) + `NestingMode`/`NestingJobStatus` enums. _(C1)_
- [ ] `Project.nestingJobs` + `User.nestingJobs` back-relations added. _(C1)_
- [ ] `server/db` barrel re-exports the two models + two enums (type-only, ADR-012). _(C1)_
- [ ] `pnpm db:generate` run; client exports them. _(C1)_
- [ ] `add_nesting_jobs` migration generated + **applied to Neon**; `migrate status` up to date; both
      tables queryable; no drift. _(C2)_
- [ ] architecture-design §2 (`NestingJob`/`Sheet` shipped shape, invariants) + §3 (`NestingService` +
      strategy) synced. _(C2)_
- [ ] `pnpm typecheck`, `lint`, `build`, `test`, `format:check` pass.

**Status: R1 COMPLETE (2026-07-11).** C1: `nesting.prisma` += `NestingJob` + `Sheet` +
`NestingMode{FAST}` / `NestingJobStatus{PENDING,RUNNING,DONE,FAILED}`; `Project.nestingJobs` +
`User.nestingJobs` back-relations; `server/db` type-only re-exports; `db:generate` run. C2: migration
`20260711151054_add_nesting_jobs` (8th) via read-only diff, **applied to Neon (ep-odd-river — the dev
DB; see URL-drift note)**; `migrate status` up to date, drift diff empty, both tables queryable;
architecture-design §2 (`NestingJob`/`Sheet` shipped shape + metrics/lifecycle invariants + Relations
`User 1—N NestingJob` SetNull) + §3 (`NestingService` only-writer, `RectanglePackingStrategy` bbox,
`computeMetrics`) synced. Full gate green: typecheck / lint / format:check / test (575) / build. Commit
msgs: C1 `feat(nesting): add NestingJob + Sheet models and nesting enums` · C2 `feat(nesting): apply
add_nesting_jobs migration and sync architecture docs`.

> **DB note (2026-07-11):** before C2, `.env` `DATABASE_URL` (runtime, ep-odd-river) and `DIRECT_URL`
> (migrations, ep-polished-cell) had drifted to **different** Neon DBs, so the dev DB lacked the FT-050
> `NestingParameters` table. Fixed by aligning `DIRECT_URL` → ep-odd-river + deploying the pending FT-050
> migration; `add_nesting_jobs` then applied cleanly to the same DB. See memory `neon-db-url-drift`.

> **Next:** R2 — the pure `RectanglePackingStrategy` (bbox MaxRects/skyline-BL) + `computeMetrics` →
> `NestingPlan`, with the `RunSnapshot`/`NestingInput` value objects (no Prisma/clock/RNG).
