# FT-020 · R4 — API routes + Server Actions

**Parent:** [02-projects.md](02-projects.md) → Requirement R4
**Depends on:** R2 (`projectService` wired in `di.ts`, `ProjectError` union), R3 (the
`projectValidators` schemas + `idParam`), FT-010 (`requireUser`, the `Result`-mapping /
i18n-key / `di.ts` conventions this mirrors).
**Goal:** the **transport layer** over `ProjectService` — REST routes for CRUD + soft
delete, and Server Actions for the dashboard's mutations. Both **authenticate → validate
→ call the same service → map the result**; neither holds business logic or an ownership
decision (those are the service's, R2). No UI yet (R5/R6).

> **Branch:** `feat/ft-020-r4-api-and-actions` (off `develop`).
> Three commits — each self-contained, leaves the repo working.

> **Parent doc synced (2026-07-04), before implementation** — the drift the R4 review
> called out is now fixed in [02-projects.md](02-projects.md), not deferred:
>
> - Dropped the stale "the service performs `assertOwnership`" from R4 (R2 resolved: **no
>   `assertOwnership`** — owner-scoped repo methods whose absence the service maps to
>   `NOT_FOUND`).
> - Corrected the "rapid-create abuse is covered by the FT-010 rate limiter" claim — that
>   limiter is **Better-Auth-internal to `/api/auth/*`** and does **not** cover
>   `/api/projects` (§ Rate limiting: gap, deferred).
> - Removed the remaining `sort` mentions (R2/R5 method lists, "sortable" acceptance
>   criterion) — ordering is fixed to the R1 index (R2/R3 decision).

---

## Design

### Transport policy

`ProjectService` is the canonical core. Two transports sit over it, both thin:

- **REST API routes** — the HTTP surface for programmatic + dashboard reads/writes.
- **Server Actions** — dashboard-only adapters (form submit → service → `revalidatePath`).

Both call the **same `projectService` singleton** from `@/server/di` — no business logic
is duplicated, and an action never calls a route over HTTP (both call the service
in-process). A route/action only: **authenticate → validate (R3) → call the service →
map `Result` to the transport's shape**.

### Route map

| Route                            | Method   | Service call                | Success                     |
| -------------------------------- | -------- | --------------------------- | --------------------------- |
| `app/api/projects/route.ts`      | `GET`    | `list(userId, listQuery)`   | `200 { items, nextCursor }` |
|                                  | `POST`   | `create(userId, { name })`  | `201 { project }`           |
| `app/api/projects/[id]/route.ts` | `GET`    | `get(userId, id)`           | `200 { project }`           |
|                                  | `PATCH`  | `rename(userId, id, name)`  | `204` (no body)             |
|                                  | `DELETE` | `delete(userId, id)` (soft) | `204`                       |

- **`archive` / `restore` are Server-Action-only in R4** (the dashboard needs them; no
  external consumer does yet). Dedicated REST endpoints (e.g. `POST /[id]/archive`) are a
  trivial add when an API client needs them — deferred (YAGNI), not precluded.
- **`advanceStatus` gets no route/action here.** It is driven by later workflow features
  (FT-030/040/060/080) through the service, never a public project endpoint (R2 invariant).
- Mutations return **`204 No Content`** (the service returns `void`); the caller refetches
  (R5 `revalidatePath` / a client refetch). Avoids a second query per write (R2 rationale).

### Authentication — reuse the existing primitive, don't fork the guard

`session.ts` already splits this correctly: **`getServerSession(): Promise<ServerSession |
null>`** is the pure lookup, and **`requireUser()`** layers the `/login` redirect on top.
So there is **one** auth implementation and R4 adds **no new guard** — the two transports
are just two projections of the same primitive:

- **Server Actions** call **`requireUser()`** — the redirect is correct for a browser form
  POST.
- **API routes** call **`getServerSession()`** directly — on `null`, return
  `401 { error: "UNAUTHORIZED" }` (never redirect: a `fetch` client would follow the 302
  and receive the HTML login page). This is exactly how `requireUser` is built, minus the
  redirect — no duplicated auth logic to drift.

### Error mapping — one table, two projections (`modules/projects/map-project-error.ts`)

Mirrors `modules/auth/map-auth-error.ts`, but a **single map** is the source of truth
(routes read `.status`, actions read `.key`) — no parallel `status`/`key` functions to
keep in sync:

```ts
export const projectErrorPresentation = {
  NOT_FOUND: { status: 404, key: "errors.notFound" }, // also foreign — non-enumerating
  INVALID_CURSOR: { status: 400, key: "errors.invalidCursor" },
  INVALID_TRANSITION: { status: 409, key: "errors.invalidTransition" },
  INVALID_LIFECYCLE: { status: 409, key: "errors.invalidLifecycle" },
  CONFLICT: { status: 409, key: "errors.conflict" },
  INTERNAL: { status: 500, key: "errors.generic" },
} satisfies Record<ProjectErrorCode, { status: number; key: string }>
```

`satisfies Record<ProjectErrorCode, …>` → a new `ProjectErrorCode` fails to compile until
it is mapped. A **Zod validation** failure (bad body/param/query) is a `400` before the
service is called; unauthenticated is `401` from the guard — neither is a `ProjectError`.

The route's JSON error body is **`{ error: <code> }`** — a stable machine code + the HTTP
status _is_ the contract; the `cause` is **logged, never sent** (no internal detail leak).

### Response shape — return the row, no DTO yet

The response is the **project row as-is** (`id, userId, name, status, archivedAt,
deletedAt, createdAt, updatedAt`, dates serialized to ISO). `userId` is the caller's own id
and `deletedAt` is always `null` in scope, so neither is sensitive — a DTO here would be an
abstraction with **no transformation behind it (YAGNI)**. Introduce `toProjectResponse`
when there is an actual divergence to model (embedded parts/reports/counts, or a public
shape that differs from the row) — later, without breaking either transport.

### Rate limiting (gap — deferred, documented)

There is **no** per-user rate limit on `/api/projects` in R4. The Better Auth limiter is
internal to `/api/auth/*`; project routes are not covered. Project writes are far less
sensitive than auth, and a per-user **project-count cap** is already scoped to FT-100
(`UsageLimitService`). A shared HTTP limiter for authenticated routes is a future
cross-cutting concern — flagged here so the parent doc's stale "covered" claim is corrected
rather than trusted.

### CSRF

Server Actions carry Next.js's built-in same-origin protection. The mutating API routes
rely on the **`SameSite` session cookie** + Better Auth `trustedOrigins` (FT-010 stance);
a dedicated CSRF token for the custom routes is deferred with the rate limiter — noted, not
silently assumed.

---

## Commit 1 — error-presentation map + i18n keys

**Time:** half-day · **Complexity:** 1/5

No new auth guard, no DTO (see Design) — this commit is just the one shared mapping the
routes and actions both read.

**Steps**

1. `src/modules/projects/map-project-error.ts` — the `projectErrorPresentation` object
   (table above), `satisfies Record<ProjectErrorCode, { status: number; key: string }>` so
   a new code fails to compile until mapped.
2. `messages/en.json` + `messages/fr.json` — add `projects.errors.*` (`notFound`,
   `invalidCursor`, `invalidTransition`, `invalidLifecycle`, `conflict`, `generic`) — the
   exact set the map references, no orphans. Both catalogs in sync.
3. Unit test — `map-project-error.test.ts`: every `ProjectErrorCode` has an entry with a
   defined `status` and a `projects.errors.*` `key` (no `undefined`); statuses match the
   documented table.

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test`.

**Commit**

```
feat(projects): add project error-presentation map (HTTP status + i18n key)
```

---

## Commit 2 — REST API routes

**Time:** one day · **Complexity:** 3/5

**Steps**

1. `src/app/api/projects/route.ts` (wrap handlers in `withRequestContext`):
   - `GET` — `getServerSession` (else 401) → parse **query** with
     `projectValidators.listQuery` (400 on invalid; a malformed cursor surfaces from the
     service as `INVALID_CURSOR` → 400) → `list` → `200 { items, nextCursor }`.
   - `POST` — `getServerSession` (else 401) → parse **body** with
     `projectValidators.create` (400 on invalid) → `create` → `201 { project }`.
2. `src/app/api/projects/[id]/route.ts` (async `params` — Next 16):
   - `GET` — validate `idParam` → `get` → `200 { project }` / `404`.
   - `PATCH` — validate `idParam` + `rename` body → `rename` → `204` / `404`.
   - `DELETE` — validate `idParam` → `delete` → `204` / `404`.
3. Every handler maps a service error via `projectErrorPresentation[error.code].status`
   with body `{ error: error.code }`, and **logs** `error.cause` (never returns it). A
   foreign id and a missing id both yield `404` (non-enumerating). Unimplemented methods
   405 by default.

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test`.
Route integration tests need a migrated DB → finalized in R7 (see Test Requirements).

**Commit**

```
feat(projects): add project REST API routes (list/create/get/rename/delete)
```

---

## Commit 3 — Server Actions (dashboard mutations)

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/app/(dashboard)/dashboard/projects/actions.ts` (`"use server"`) — one action per
   dashboard mutation: `createProjectAction`, `renameProjectAction`, `archiveProjectAction`,
   `restoreProjectAction`, `deleteProjectAction`. Each follows the FT-010 shape:
   - `requireUser()` **outside** the try (redirect halts on no session).
   - `safeParse` with the R3 schema → `{ ok: false, error: issues[0].message }` (i18n key)
     on failure.
   - Call `projectService.*`; on `!result.ok` →
     `{ ok: false, error: projectErrorPresentation[code].key }` and `logger.warn`; on
     success → `revalidatePath(PROJECT_ROUTES.list)` and
     `{ ok: true, … }`. Unexpected throw → `logger.error` + `{ ok: false, error: "errors.generic" }`.
   - Return type is a discriminated `{ ok: true; … } | { ok: false; error: string }`.
2. Add `PROJECT_ROUTES` (list + detail paths) wherever `AUTH_ROUTES` lives, for
   `revalidatePath` and later R5/R6 links.
3. Unit tests — mock `projectService` (from `di`) + `requireUser`: each action forwards the
   session `userId` (never a client value), maps a service error to the right key, and
   revalidates on success.

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test`.

**Commit**

```
feat(projects): add project dashboard Server Actions
```

---

## Edge Cases

- **Unauthenticated** — API route → `401 { error: "UNAUTHORIZED" }` (no redirect); Server
  Action → `redirect("/login")` (browser navigates). Never leaks whether the id exists.
- **Foreign / missing project** (any `[id]` route or single-entity action) → `404` /
  `NOT_FOUND` key, identical for both — no `403`, no existence leak (R2 policy surfaced).
- **Malformed / whitespace name** → `400` / field key (R3 `name`), service never called.
- **Malformed `id` param** (not a cuid) → `400` (R3 `idParam`), no DB round-trip.
- **Malformed / tampered `?cursor=`** → `INVALID_CURSOR` → `400` (R2 · C1), not `500`.
- **`limit` over max / non-numeric** → `400` (R3 `listQuery`), never an unbounded query.
- **Client-supplied `userId`/`status` in a body** → stripped by the R3 `.strip()` schema;
  the service always takes `userId` from the session, never the payload.
- **Row leaves scope mid-write** (concurrent delete) → service `0 rows → NOT_FOUND` → `404`.
- **DB unreachable** → service `INTERNAL` → `500 { error: "INTERNAL" }`; `cause` logged, not
  sent.
- **Unimplemented method** on a route (e.g. `PUT`) → `405` (Next.js default).

---

## Test Requirements

### Unit (Vitest) — ship with the relevant commit

- **C1** `projectErrorPresentation` — every `ProjectErrorCode` has an entry with the
  documented HTTP status and a defined `projects.errors.*` key (no `undefined`).
- **C3** each action — forwards the session `userId` (never a client value); a service
  error maps to the expected i18n key; `revalidatePath` is called on success only; a Zod
  failure returns the field key without calling the service.

### Integration (Vitest — real migrated DB, R7)

- `GET`/`POST /api/projects` + `GET`/`PATCH`/`DELETE /api/projects/[id]`: create → list →
  get → rename → delete happy paths; **foreign project → 404** (the key security test);
  unauthenticated → 401; malformed body → 400; `limit` over max → 400; **malformed cursor
  → 400** (not 500); cursor pagination stable across an inserted row.

### E2E (Playwright, R7)

- Covered by the R5–R7 create → list → rename → archive → restore → delete flow (the
  actions are exercised through the UI).

---

## Definition of Done for R4

- [x] API routes call the existing `getServerSession()` (401 on `null`, no redirect);
      Server Actions call `requireUser()`. **No new auth guard** — one implementation.
- [x] `map-project-error.ts` — `projectErrorPresentation` exhaustive over `ProjectErrorCode`
      (`status` + `key`), `satisfies`-guarded. No DTO (row returned as-is).
- [x] `app/api/projects/route.ts` (GET list / POST create) + `app/api/projects/[id]/route.ts`
      (GET / PATCH rename / DELETE soft): authenticate → validate (R3) → service → map. No
      business logic or ownership decision in the route.
- [x] Server Actions (create/rename/archive/restore/delete) over the **same** service,
      `revalidatePath` on success, i18n-key errors.
- [x] Foreign/missing → 404 (non-enumerating); unauth → 401 (route) / redirect (action);
      validation → 400; bad cursor → 400; internal → 500 with `cause` logged not sent.
- [x] `messages/en.json` + `messages/fr.json` carry `projects.errors.*`; no orphaned key.
- [x] `advanceStatus` is not exposed as a route/action (later features drive it).
- [x] Unit tests green (C1 map, C3 actions); integration/e2e deferred to R7.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Status: R4 COMPLETE (2026-07-04) — C1 + C2 + C3 shipped; 203 tests green (+16 over R3's
187). Committed on `feat/ft-020-r4-api-and-actions`.**

### Deviations from the plan (accepted)

- **`withRequestContext` generalized** to forward extra handler args (`(request, ...args)`),
  so a dynamic route's `{ params }` context reaches the handler. Backward compatible (the
  health route passes one arg). It only forwarded `request` before.
- **Shared route helper `app/api/projects/http.ts`** (`unauthorized`/`badRequest`/
  `noContent`/`projectErrorResponse`/`readJson`) — keeps the 5 handlers DRY instead of
  inlining status/body in each. `projectErrorResponse` logs `cause` for 5xx only.
- **Validation 400 body is `{ error: "VALIDATION" }`** and unauth is `{ error:
"UNAUTHORIZED" }` — machine codes outside the `ProjectError` union (neither is a service
  error), consistent with the `{ error: <code> }` contract.
- **`createProjectAction` returns `{ ok: true, id }`** (the others return `{ ok: true }`) so
  the R5 dialog can navigate to the new project without a refetch.
- **Lifecycle actions share a private `runMutation` tail** (service call → error-key map →
  revalidate → catch) — one place for the void-mutation glue.

> **Next:** R5 — projects list UI (Server Component + DataTable, cursor "load more",
> All/Active/Archived filter, `NewProjectDialog` using the R3 schema + the create action).
