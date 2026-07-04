# FT-020 — Projects

**Status:** Complete — R1–R7 shipped (2026-07-04).
**Depends on:** FT-010 (authenticated users; the `ownerId` scoping rule)
**Core modules:** `modules/projects`, `server/db`, `app/(dashboard)/dashboard/projects`
**Last Updated:** 2026-07-04

> The first **user-owned resource** and the second real database schema + migration.
> Gives each authenticated user a persistent project workspace — the container every
> later feature (files, parts, nesting, reports) hangs off. No sharing, no teams (MVP).
> See `docs/features/main.md` FT-020 and `docs/architecture-design.md` §2 (schema),
> §3 (`ProjectService`), §1 (route map).

---

## Security Model & Policies

FT-020 is the first feature where the FT-010 **Authorization** rules bite. It does not
introduce new security policy; it **applies** the one defined in
`docs/features/01-authentication/01-authentication.md` § Security Model.

- Every project is owned by exactly one user. There are no roles/teams (MVP).
- **Authorization is a _service_ responsibility, enforced on every read and mutate —
  never in the UI, the route, or the repository.** The repository is **business-rule
  agnostic**: it runs owner-scoped _queries_ but decides nothing. The service owns the
  _policy_ — it scopes every call by the session `userId` and treats a missing/foreign
  row as `NOT_FOUND` (see R2). There is no separate `assertOwnership` function: ownership
  is enforced by owner-scoped repository methods, and the service maps their absence
  signal to 404.
- Every project query is scoped by the caller's `userId` — a **query scope**, part of
  the query, not an authorization decision (which is why it lives in the repository):

  ```ts
  // ✅ owner-scoped — id AND owner; absence (missing or foreign) → NOT_FOUND
  where: { id, userId: session.user.id }
  // ❌ never — trusts the client-supplied id alone
  where: { id }
  ```

- **Never trust a client-provided `userId`/`ownerId`.** It always comes from the
  server session.
- A foreign-owned or non-existent project id must return the **same** result (404 /
  "not found"), never a 403 that confirms the row exists (no cross-tenant enumeration).
- All list queries default to the caller's own, non-deleted projects.

---

## Domain Model

### Project.status — workflow state machine (5 states)

```text
DRAFT → FILES_UPLOADED → PARTS_READY → NESTED → REPORT_READY
```

- `DRAFT` — project created, nothing uploaded yet.
- `FILES_UPLOADED` — at least one file uploaded, parsing not complete (FT-030 drives).
- `PARTS_READY` — parts confirmed, ready to nest (FT-040).
- `NESTED` — a nesting result exists (FT-060).
- `REPORT_READY` — a PDF report exists (FT-080). The UI label is "Report Generated";
  the enum name is a **state**, not an event, so a report _regeneration_ leaves the
  project in `REPORT_READY` rather than needing a "generated-again" state.

Status is an **explicit** column, not inferred from related rows. Transitions are
**forward-only** in the MVP. **FT-020 owns the state machine** (the enum + the
`canTransition` guard); later features _trigger_ transitions **only through
`ProjectService.advanceStatus()`** — never a raw `prisma.project.update({ status })`
inside FT-030/040/060/080. FT-020 owns the enum, the initial `DRAFT`, and the guard,
not the events that fire them. Renamed from the architecture-design §2 `REPORTED`/4-state
set — §2 is updated in R1 to match this 5-state workflow (the `main.md` workflow diagram
is the source of truth for the milestones).

### Lifecycle — archive vs delete (two distinct, terminal delete)

```text
Active ──archive──▶ Archived ──restore──▶ Active
                        │
                     delete
                        ▼
                    Deleted (terminal)
```

- **Active** — `archivedAt = null, deletedAt = null`. Shown in the default list.
- **Archived** — `archivedAt` set. Reversible (restore clears it). Hidden from the
  default list; visible under an "Archived" filter. Project + all children preserved.
- **Deleted** — `deletedAt` set (soft delete). **Terminal from the application UI**:
  never listed, not restorable by the user. The data remains soft-deleted in the
  database until a future retention/purge process removes it (out of scope here).

Delete is independent of archive: a project can be deleted from either Active or
Archived. Lifecycle (`archivedAt`/`deletedAt`) is **orthogonal** to workflow
`status` — archiving a `NESTED` project keeps its status.

---

## Requirements

### R1 — Project schema + migration (second real migration)

- Add the `Project` model to `prisma/schema/` (own file, e.g. `project.prisma`):
  `id`, `userId` (FK → `user`, indexed), `name`, `status` (`ProjectStatus` enum, 5
  states, default `DRAFT`), `archivedAt?`, `deletedAt?`, `createdAt`, `updatedAt`.
- Add the `ProjectStatus` enum (`DRAFT, FILES_UPLOADED, PARTS_READY, NESTED,
REPORT_READY`).
- Composite index sized for the default list query **and** keyset pagination: cover
  `userId` + the soft-delete/archive scope + the `(createdAt, id)` ordering key (e.g.
  `@@index([userId, deletedAt, archivedAt, createdAt])`) — refined in R2 against the
  real query plan.
- Relation on `User`: `projects Project[]`.
- **Update `docs/architecture-design.md` §2** `Project` table + `Relations` to the
  5-state enum, `archivedAt`, and timestamps (keep docs in sync — CLAUDE.md rule).
- Generate + run the migration against Neon (`DIRECT_URL`); a live query returns.

### R2 — Project repository + `ProjectService`

- `modules/projects/domain/project-status.ts` — the pure state machine (`canTransition`
  - lifecycle guards). Moved here from R3 because the service can't guard transitions
    without it (see R2 doc).
- `modules/projects/repositories/project.repository.ts` — the **only** place that
  touches Prisma for projects; **business-rule agnostic** (owner-scoped queries, no
  policy). Curried on `Db` (transaction-ready). Data-access primitives: `create`,
  `findById` (owner-scoped), `findMany` (owner-scoped keyset page + filter; fixed
  `(createdAt DESC, id DESC)` order, no `sort`), `rename`, `archive`, `restore`,
  `delete` (soft), `updateStatus` — single-entity
  writes are owner-scoped and report rows-affected. `select` only required fields.
- `modules/projects/services/project.service.ts` — business logic per ADR-012
  (Action/API → service → repository → prisma). Owns the **authorization policy** (repo
  `null` / `affected === 0 → NOT_FOUND`; foreign == missing) and the **status guard**.
  Explicit service API — the boundary contract for R4/R5/R6 and later features:

  ```ts
  create(userId, input) // → DRAFT
  rename(userId, id, name)
  archive(userId, id)
  restore(userId, id)
  delete (userId, id) // soft
  get(userId, id) // owner-scoped; NOT_FOUND on foreign/missing
  list(userId, query) // keyset page + filter (opaque cursor); fixed order, no sort
  advanceStatus(userId, id, to) // the ONLY status writer (guarded); later features call this
  ```

- Wire into `server/di.ts` alongside the auth services; inject `now: () => Date`.
- Never accept a client `userId` — every method takes it from the caller's session.
- Multi-repository flows (later features) are orchestrated in the service via
  `withTransaction`, never in a "transactional" repo variant.
- **Naming/CQRS note:** one `ProjectService` for the MVP (avoid premature abstraction).
  The command/query split (`ProjectCommandService` / `ProjectQueryService`) is a
  documented future refactor once FT-030/040/060/080 grow the surface — the method list
  above already separates cleanly, so the split is mechanical when it's warranted.

### R3 — Validators (payload + query)

> The domain state machine (`canTransition` + lifecycle guards) moved to **R2** — the
> service depends on it. R3 is Zod validation only.

- `modules/projects/validators/` (Zod, single source of truth for form + server) —
  **payload validation only** (_is this input well-formed?_):
  - create/rename: `name` (trim, 1–120 chars, non-empty after trim).
  - route param: `idParam` (`id` is a cuid) — so the `/projects/[id]` param is Zod-checked
    before any DB round-trip.
  - list query: **cursor pagination** — `cursor?` (opaque string; encoding stays inside
    the repository), `limit` (coerced from the string search param, bounded 1–100,
    default 20), `filter` (`active`/`archived`/`all`; `all` = active + archived, still
    excludes deleted). Reject out-of-range/invalid values; don't clamp silently past the
    max. **`sort` dropped** — R2 fixed ordering to the R1 index `(createdAt DESC, id DESC)`;
    alternate sort keys each need their own index and arrive with the feature that measures
    the need (a single-value `sort` union is dead code).

**Pagination decision — cursor (keyset), not offset.** Offset `page`/`pageSize` drifts
when rows are inserted/archived between page loads and scans skipped rows; keyset on
`(createdAt, id)` is stable and index-friendly (matches the R1 composite index). Chosen
now, before any client depends on offset semantics.

### R4 — API routes + Server Actions

- **Transport policy (explicit):** the **API routes are the canonical transport layer**
  for project operations. **Server Actions exist solely as thin UI adapters** for the
  Next.js dashboard (form submission, `revalidatePath`, optimistic UI). Both
  authenticate, validate, and delegate to the **same `ProjectService`** — no business
  logic is duplicated between them.
- `app/api/projects/route.ts` — `GET` (cursor list) / `POST` (create).
- `app/api/projects/[id]/route.ts` — `GET` / `PATCH` (rename) / `DELETE` (soft).
- Server Actions for dashboard mutations (rename, archive, restore, delete) →
  `revalidatePath` the list.
- Auth: **API routes use `getServerSession()` (401 on no session, no redirect); Server
  Actions use `requireUser()` (redirects)** — one primitive, two projections, no new guard.
- Routes/actions only: authenticate → validate (R3) → call service → **map the `Result`**
  → return. Ownership is **not** re-checked here: the service's owner-scoped methods
  already collapse missing/foreign to `NOT_FOUND` (no `assertOwnership`). **No business
  logic, no ownership decision, in the route.**
- Non-enumerating errors via a single `projectErrorPresentation` map (code → HTTP status +
  i18n key); localized messages; rate-limit note (see Edge Cases).

### R5 — Projects list UI

- `app/(dashboard)/dashboard/projects/page.tsx` — Server Component listing the caller's
  projects: DataTable (name, status badge, updated), cursor pagination ("load more" /
  next-page via the returned cursor), and an **All / Active / Archived** filter tab. No
  sort control (fixed `(createdAt DESC, id DESC)` order — R2/R3).
- `EmptyState` (no projects → "create your first"), loading skeleton, `NewProjectDialog`
  (create form, RHF + R3 validators).
- i18n (`en`/`fr`), dark mode, responsive, no hardcoded strings.

### R6 — Project overview UI + lifecycle actions

- `app/(dashboard)/dashboard/projects/[projectId]/page.tsx` — overview: name, workflow
  **status stepper** (5 states), summary. 404 for foreign/missing (ownership).
- Inline rename; archive / restore / delete actions with confirm dialogs (delete =
  destructive confirm). Optimistic or revalidate-on-action.
- i18n, dark, responsive, loading + error states.

### R7 — Tests

Each transport is tested where it is **canonical** (see `R7-tests.md`): the REST API owns
programmatic access, Server Actions own the dashboard — so a lifecycle is not double-asserted
across both layers.

- **Unit:** validators (create/rename/list-query accept/reject); `canTransition` +
  lifecycle guard (`domain/project-status.ts`); `ProjectService` with a mocked repository
  (ownership asserted, illegal transition rejected, defaults applied); R5/R6 component
  control flow.
- **Transport-level (handler):** the REST routes (`route.test.ts` + `[id]/route.test.ts`)
  and Server Actions (`actions.test.ts`) with the session + service seam mocked — status
  matrix (200/201/204/400/401/404/500), body shape, **foreign project → 404** (the key
  security test), `cause` never in the body. REST owns list/create/pagination/ownership/
  validation; Server Actions own rename/archive/restore/delete/`loadMore`/revalidation.
- **E2E (Playwright):** the unauthenticated `(dashboard)` guard on the projects routes
  (`projects-auth.spec.ts`) — no seeded user, no DB writes. The authenticated lifecycle is
  proven at the handler layer above; authenticated Playwright infra is intentionally not
  built (matches FT-010). Per-R docs each carry a `Test Requirements` section.
- **Deferred (documented, not silently skipped):** the real keyset-cursor SQL + filter
  semantics live in the Prisma repository and need a real Postgres — no DB harness is added
  in FT-020.

---

## Acceptance Criteria

- [x] An authenticated user can create a project (defaults to `DRAFT`) and it appears in
      their list.
- [x] A user can rename a project; the new name is validated (1–120 chars, trimmed).
- [x] A user can archive a project (hidden from the default list) and restore it.
- [x] A user can delete a project (soft delete); it no longer appears anywhere in the UI.
- [x] The list is cursor-paginated (fixed order, no sort control); an All/Active/Archived
      filter works.
- [x] `Project.status` reflects the 5-state workflow; illegal transitions are rejected;
      status is written only via `ProjectService.advanceStatus`.
- [x] A user **cannot** read, rename, archive, or delete another user's project
      (ownership-scoped; foreign id → 404, no existence leak).
- [x] `prisma migrate` applies the `Project` schema against Neon (`DIRECT_URL`); a live
      query returns.
- [x] architecture-design §2 updated to the 5-state enum + lifecycle columns.
- [x] All FT-000 gates pass: typecheck, lint, format, `pnpm test`, `pnpm e2e`, build.

---

## Edge Cases

- **Empty / whitespace-only name** → rejected by the validator (trim then check).
- **Duplicate name** → allowed (names are not unique; users may reuse). Documented so
  it isn't re-debated.
- **Rename / archive / delete a foreign or non-existent project** → 404, never 403 that
  confirms existence (no cross-tenant enumeration).
- **Restore a non-archived or deleted project** → rejected by the lifecycle guard.
- **Delete an archived project** → allowed (delete is independent of archive).
- **Illegal status transition** (e.g. `DRAFT → NESTED`) → rejected by `canTransition`.
- **Pagination** — `limit` over max → validation error (never an unbounded query); a
  malformed/tampered `cursor` → `INVALID_CURSOR` → **400** (mapped by the service, not a
  silent full scan — R2·C1), the cursor stays opaque to the validator; a cursor past the
  end → empty page with no next cursor.
- **Concurrent rename/delete** → last-write-wins on rename; a delete after a read that
  no longer matches the ownership+`deletedAt` scope is a no-op 404.
- **Rapid create abuse** → **not** rate-limited in FT-020. The FT-010 limiter is
  Better-Auth-internal to `/api/auth/*` and does **not** cover `/api/projects`; a shared
  HTTP limiter for authenticated routes (and CSRF tokens for the custom routes) is a
  deferred cross-cutting concern. No per-user project-count cap either (plan limits are
  FT-100 `UsageLimitService`).

---

## Tests

### Unit (Vitest)

- Project validators (create/rename/list-query) — accept valid, reject invalid.
- `canTransition` / lifecycle guards — legal vs illegal moves.
- `ProjectService` — mocked repo: ownership enforced, defaults applied, illegal ops
  rejected.

### Transport-level / handler (Vitest)

- **REST** — `/api/projects` + `/api/projects/[id]`: status matrix
  (200/201/204/400/401/404/500), body shape (current no-DTO contract), JSON content-type,
  `204` empty body, **foreign project → 404**, `INTERNAL` `cause` never in the body.
- **Server Actions** — `actions.ts`: create/rename/archive/restore/delete + `loadMore`;
  session user forwarded (never a client value), validation → key, error → key,
  `revalidatePath` on success (incl. the R6 detail segment).

### Security / hardening

- Cross-tenant access (read/rename/archive/delete another user's project) → denied,
  no existence leak (foreign id → 404, identical to missing).
- Client-supplied `userId` in a body/param is ignored; ownership comes from the session.
- **Deferred:** a shared HTTP rate-limiter + CSRF for `/api/projects`, and a real-Postgres
  repository integration test (keyset SQL + filter semantics) — cross-cutting concerns
  documented, not silently skipped.

### E2E (Playwright)

- `projects-auth.spec.ts` — unauthenticated `/dashboard/projects` (+ nested id) → `/login`.
  The authenticated lifecycle is covered at the handler layer above.

---

## Build Order (execution sequence)

1. R1 — schema + enum + second migration (+ architecture-design §2 sync).
2. R2 — `domain/project-status.ts` state machine + repository + `ProjectService`
   (ownership policy, keyset pagination, `advanceStatus`) + DI wiring.
3. R3 — Zod validators: create/rename payloads + `idParam` + the cursor list-query schema
   (no `sort`).
4. R4 — API routes + Server Actions.
5. R5 — projects list UI (DataTable, pagination, filter, create dialog).
6. R6 — project overview UI + lifecycle actions.
7. R7 — tests (unit / transport-level handler / e2e auth-wiring), finalize.

---

## Exit Criteria

Authenticated users can create, rename, list (paginated + filtered), archive, restore,
and delete their own projects; ownership is enforced server-side with no cross-tenant
leak; the workflow status machine is explicit and guarded; the schema is migrated to
Neon; and the repo stays green (all FT-000 gates + new project tests) — ready for FT-030
to attach file uploads to a project.

---

## Definition of Done

Follows `docs/definition-of-done.md`:

- [x] TypeScript compiles (strict, no `any`)
- [x] ESLint passes (incl. layer boundaries + no raw `process.env`/`console`)
- [x] No duplicated code
- [~] Responsive UI — built mobile-first with semantic layout classes; not browser-QA'd
- [~] Dark mode — built with semantic tokens (no hardcoded colors); not browser-QA'd
- [x] i18n — `en`/`fr`, no hardcoded user-facing strings
- [x] Error handling — meaningful errors; no internal detail; non-enumerating 404s
- [x] Loading states — list, dialogs, async actions
- [x] Empty states — no projects, empty archived filter
- [x] Tests — unit + transport-level handler + e2e per `Test Requirements`
- [x] Documentation updated — this file, per-R plan docs, architecture-design §2

### Architecture gates

- [x] No business logic in UI or routes (services own it)
- [x] Data access only via `server/db` + `modules/projects` repository (ADR-012)
- [x] Ownership policy decided in `ProjectService` (owner-scoped repo methods →
      `NOT_FOUND` on absence), never repo/route/UI; no client-supplied owner
- [x] API routes canonical; Server Actions are thin adapters over the same service (no
      duplicated logic); status written only via `advanceStatus`

---

## Out of Scope (MVP non-goals)

Sharing / collaboration, teams / organizations, project templates, duplication /
cloning, per-user project quotas (→ FT-100 `UsageLimitService`), hard purge / retention
jobs for deleted projects, activity log / audit trail beyond the FT-010 security events,
tags / folders / search beyond name sort+filter.

## Future (intentional extension points)

The lifecycle columns (`archivedAt`/`deletedAt`) and explicit status machine leave room
for: a retention/purge job, restore-from-trash, richer filtering/search, and per-plan
project caps — none require re-architecting the module. `ProjectService` is structured
for a later **command/query split** (`ProjectCommandService` / `ProjectQueryService`)
once FT-030+ grow the surface; the `advanceStatus` seam means later features drive the
workflow without touching Prisma directly.

---

## Open Decisions (resolved 2026-07-03)

- **Status enum** — 5 states (`DRAFT, FILES_UPLOADED, PARTS_READY, NESTED,
REPORT_READY`); enum names states not events (regeneration stays `REPORT_READY`);
  architecture-design §2 updated in R1. ✅
- **Archive vs delete** — two distinct mechanisms: `archivedAt` (reversible) +
  `deletedAt` (terminal soft delete). ✅
- **Pagination** — cursor/keyset on `(createdAt, id)`, not offset (stable, index-friendly;
  locked before clients depend on offset). ✅
- **List filter** — `all` / `active` / `archived` (all three exclude deleted). ✅
- **Ownership layering** — repository is business-rule agnostic (owner-scoped queries);
  `ProjectService` owns the policy (absence → `NOT_FOUND`), no separate `assertOwnership`. ✅
- **Transport** — API routes canonical; Server Actions are thin UI adapters over the
  same service. ✅
- **Status writes** — only via `ProjectService.advanceStatus`; later features never
  write `status` directly. ✅
- **Naming** — single `ProjectService` for the MVP; command/query split deferred. ✅
- **Name uniqueness** — not unique (duplicates allowed). ✅
- **Project-count limits** — deferred to FT-100 (billing/usage). ✅

---

## Related

- `docs/features/main.md` — FT-020
- `docs/features/01-authentication/01-authentication.md` — Security Model (ownership)
- `docs/architecture-design.md` §1 (route map), §2 (schema), §3 (`ProjectService`)
- ADR-012 (data-access layer), ADR-005 (Neon), ADR-013 (logging)
