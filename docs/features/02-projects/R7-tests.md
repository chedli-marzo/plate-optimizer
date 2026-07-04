# FT-020 · R7 — Tests & FT-020 wrap-up

**Parent:** [02-projects.md](02-projects.md) → Requirement R7
**Depends on:** R2 (domain + service), R3 (validators), R4 (REST routes + Server Actions +
`http.ts` + error map), R5 (list UI + `loadMoreProjectsAction`), R6 (overview + lifecycle).
**Goal:** finish the FT-020 test pyramid and close the feature. Unit coverage is largely
complete; R7 focuses on **transport-level** tests (each transport tested where it's canonical —
REST routes for the API, Server Actions for the dashboard) and feature wrap-up. E2E stays a
thin **wiring** smoke.

> **Branch:** `feat/ft-020-r7-tests` (off `develop`).
> Two commits — each self-contained, leaves the repo green.

---

## Design

### Testing philosophy — match FT-010, test each transport where it's canonical

After R5/R6 the dashboard drives every **mutation** through **Server Actions**; the **REST
API** is the programmatic surface (+ `loadMoreProjectsAction`'s sibling read). So we don't
double-assert the same lifecycle across two layers — each transport is tested where it owns
behavior. This mirrors FT-010 R11, which kept authenticated flows at the integration/unit
layer and E2E to routing legs, deliberately **not** building authenticated-browser infra.

**Three layers:**

- **Unit** — already complete (see § Test Requirements). No new work; this doc audits it.
- **Transport-level (handler)** — the new work: route tests + the one missing Server Action
  test. These mock the layer directly below (session + service), so they are **handler-level**,
  not full multi-component integration — named accordingly to avoid misleading a contributor.
- **E2E** — shrunk to wiring: the `(dashboard)` guard on the projects routes. No seeded user,
  no DB writes, no `storageState` — consistent with FT-010's documented choice.

### Route tests (handler-level) — what only the API owns

`route.test.ts` + `[id]/route.test.ts` call the exported handlers directly with
`getServerSession` + `projectService` **mocked** (the same seam style as `actions.test.ts`).
They test the route's real responsibility — authenticate → validate (real R3 schemas) → call →
**map the `Result` via `http.ts`** — without a DB (they mock the seam, so it's handler-level,
not multi-component "integration"):

- **Collection** (`/api/projects`): `GET` list → `200 { items, nextCursor }`; `POST` create →
  `201 { project }`. Unauthenticated → `401 { error: "UNAUTHORIZED" }`. Malformed query / body
  → `400 { error: "VALIDATION" }` (service never called). An `INTERNAL` service error →
  `500 { error: "INTERNAL" }` with the **`cause` never in the body** (logged only).
- **Item** (`/api/projects/[id]`): `GET` → `200 { project }`; `PATCH` rename → `204`; `DELETE`
  → `204`. A **foreign / missing id → `404`** (service maps ownership absence to `NOT_FOUND`;
  the route never distinguishes) — the load-bearing security assertion. Non-cuid id → `400`.
  `params` is a Promise (Next 16) — awaited in the handler.
- **Body shape (current contract, no DTO).** R4 deliberately returns the Prisma row **as-is**
  (no `toProjectResponse` — YAGNI). The test **pins that contract**: `{ project }` carries
  `id/name/status/createdAt/updatedAt` plus `userId` (the caller's own) and `deletedAt` (always
  `null` in scope). This is a **regression guard on the current shape**, not an omission check —
  if a DTO is later introduced (to drop `userId`/`deletedAt`), this test is where it flips.
- **HTTP helpers.** One assertion each that a JSON response sets the JSON `content-type` and
  that a `204` (rename/delete) has an **empty body** — so `http.ts`
  (`unauthorized`/`badRequest`/`noContent`/`projectErrorResponse`/`readJson`) is covered through
  the routes rather than in a redundant standalone suite. The **status matrix** (404/400/409/500)
  is asserted to come from `projectErrorPresentation`.

**Not tested here (deferred, documented):** the real keyset-cursor SQL + filter semantics live
in the **Prisma** repository and need a real Postgres to verify. Per the R7 decision we do
**not** add a DB harness now (the repo is small; cursor logic isn't yet sophisticated). The
service contract around the cursor is unit-tested with a mocked repo; the SQL itself is a known
gap until a repository integration test is justified.

### Server Action tests (handler-level) — what the dashboard owns

Already covered by `actions.test.ts` (R4·C3, extended in R6): `create`/`rename`/`archive`/
`restore`/`delete` each assert the **session** user id is forwarded (never a client value),
validation short-circuits before the service, a service error maps to its i18n key,
`revalidatePath` is called on success (R6: rename/archive/restore also revalidate the detail
segment; delete does not), and an unexpected throw becomes `generic`. **One gap** remains:
`loadMoreProjectsAction` (R5) is untested — R7 adds it here, alongside its siblings (validation
→ key, error → key, success → `{ items, nextCursor }`, session forwarded).

### E2E — wiring smoke only

`tests/e2e/projects-auth.spec.ts` (named for what it tests — dashboard **auth wiring**, not
"projects"): an **unauthenticated** visit to `/dashboard/projects` (and a nested
`/dashboard/projects/<id>`) redirects to `/login` — the `(dashboard)` guard is wired for the
new routes. That's the leg that needs no auth infra; the full authenticated lifecycle is proven
at the handler layer above (per the R7 decision — no authenticated Playwright infra). If
authenticated E2Es are ever justified, they'd live in siblings (`projects-lifecycle.spec.ts`,
`projects-pagination.spec.ts`) with their own seeding harness.

### Documentation & wrap-up

- Reword the parent `02-projects.md` **R7** section to reflect the transport split (REST owns
  list/create/pagination/ownership/validation; Server Actions own rename/archive/restore/
  delete/revalidation) instead of the pre-R6 "REST does everything" wording.
- Flip the parent **Acceptance Criteria** + mark FT-020 done. `architecture-design §2` already
  synced (R1). Note the standing deferred gaps (rate-limit + CSRF on `/api/projects`;
  real-Postgres repo test) so they aren't lost.

---

## Commit 1 — route tests + `loadMore` Server Action test

**Time:** one day · **Complexity:** 3/5

**Steps**

1. **REST route tests.**
   - `src/app/api/projects/route.test.ts` — `GET`/`POST`: 200/201 + body shape (current
     contract: `{ project }` includes `userId`, `deletedAt: null`); JSON `content-type`; 401
     unauth; 400 malformed query/body; `INTERNAL` → 500 with `cause` absent from the body.
   - `src/app/api/projects/[id]/route.test.ts` — `GET`/`PATCH`/`DELETE`: 200 + body shape / 204
     with **empty body**; **foreign → 404**; non-cuid → 400; 401 unauth; `params` Promise awaited.
2. **Extend the Server Action tests** with `loadMoreProjectsAction`: add `list` to the mocked
   `projectService`; assert validation → key, service error → key, success →
   `{ items, nextCursor }`, session user forwarded.

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test`.

**Commit**

```
test(projects): add REST route tests and the load-more action test
```

---

## Commit 2 — E2E wiring smoke + parent-doc sync + FT-020 wrap-up

**Time:** half a day · **Complexity:** 2/5

**Steps**

1. `tests/e2e/projects-auth.spec.ts` — unauthenticated `/dashboard/projects` (+ nested id) →
   `/login`.
2. Reword `02-projects.md` R7 to the transport split; flip **Acceptance Criteria**; mark
   FT-020 complete; restate the deferred gaps (rate-limit/CSRF, real-Postgres repo test).
3. Confirm the full gate incl. `pnpm e2e` locally (build + start).

**Verify** — full gate set **+ `pnpm e2e`**.

**Commit**

```
test(projects): add dashboard auth-wiring e2e; close FT-020
```

---

## Commit 3 — align existing test filenames with the convention

**Time:** short · **Complexity:** 1/5

Repo-wide housekeeping now that `docs/coding-standards.md` § Testing defines the
layer-by-filename convention (unit `*.test.ts(x)` · integration `*.integration.test.ts` · e2e
`tests/e2e/*.spec.ts`). This is not projects-only — it aligns the whole suite so a filename
declares the test's scope.

**Steps**

1. Audit every `src/**/*.test.ts(x)` against the classification rule (§ Design). Rename any
   whose scope is **integration** (≥2 real layers or real infra) to `*.integration.test.ts`,
   and any Vitest file misfiled as `*.spec.ts` to `*.test.ts`. E2E stays `tests/e2e/*.spec.ts`.
2. Update any path references (none expected — Vitest resolves by glob). Pure renames; no test
   logic changes; gates stay green.

**Audit result (2026-07-04).** The suite **already conforms**: the only integration test is
`src/server/auth/auth-flows.integration.test.ts` (real Better Auth flows against an in-memory
instance) and it is correctly suffixed; every other `src` test mocks its collaborator (unit →
`.test.ts` / `.test.tsx`); e2e is `.spec.ts` under `tests/e2e/`. Borderline server tests
(`email-service`, `render-auth-email`, `profile.service`, `request-context`) were checked and
are unit (injected fakes / single layer). **No renames are required today** — this commit
records the audit and is where a future mislabel is corrected. If it moves no files at
implementation time, fold the audit note into Commit 2 rather than an empty commit.

**Commit** (only if files actually move)

```
test: align test filenames with the layer naming convention
```

---

## Edge Cases

- **Foreign / missing id (REST)** → `404`, identical for both — no 403, no existence leak
  (the one cross-tenant test that must never regress).
- **`INTERNAL` (REST)** → `500 { error: "INTERNAL" }`, `cause` logged, **never** serialized.
- **Malformed JSON body** → `readJson` returns `undefined` → validation `400` (no throw).
- **Tampered `cursor` (REST)** → `400` (service maps `INVALID_CURSOR`); the route never scans.
- **`loadMore` with a bad cursor/limit** → returns `{ ok: false, error }`, never throws.
- **Unauthenticated REST** → `401` JSON (never a redirect a fetch can't follow); unauthenticated
  **dashboard** → redirect to `/login` (the E2E leg).
- **Response body (no DTO)** → the row is returned as-is (`userId` present, `deletedAt` null);
  the route test pins this shape as a regression guard, not an omission check.
- **Real keyset SQL / filter correctness** → not covered in-process; deferred to a future repo
  integration test (documented, not silently skipped).

---

## Test Requirements

### Unit (Vitest) — already in place (audit)

- `project-validators.test.ts` — create/rename accept & reject (empty/whitespace/>120), `idParam`
  cuid, `listQuery` filter/cursor/limit coercion + bounds.
- `project-status.test.ts` — `canTransition` forward-only; `canArchive`/`canRestore`/`canDelete`.
- `project.service.test.ts` — ownership (null/0 → `NOT_FOUND`), illegal transition/lifecycle
  rejected, cursor error → `INVALID_CURSOR`, `advanceStatus` sole status writer.
- `map-project-error.test.ts`, `status-presentation.test.ts` — exhaustive presentation maps.
- `status-stepper` / `rename-project-field` / `project-lifecycle-actions` / `[projectId]/page`
  (R6) — component control flow.

### Transport-level / handler (Vitest)

- **REST routes** — `route.test.ts` + `[id]/route.test.ts`: status matrix
  (200/201/204/400/401/404/500), body shape (current no-DTO contract), JSON `content-type`, `204`
  empty body, **foreign → 404**, `cause` never in body. (New — Commit 1.)
- **Server Actions** — `actions.test.ts`: create/rename/archive/restore/delete (session forwarded,
  validation, error→key, `revalidatePath` incl. R6 detail path) + **`loadMoreProjectsAction`**
  (new — Commit 1). Both mock the session + service seam (handler-level, not multi-component).

### E2E (Playwright)

- `projects-auth.spec.ts` — unauthenticated `/dashboard/projects` (+ nested id) → `/login`. (New —
  Commit 2.) The authenticated lifecycle is covered at the handler layer above.

---

## Definition of Done for R7

- [x] REST route tests: full status matrix + body shape (current no-DTO contract) + JSON
      `content-type` + `204` empty body + **foreign → 404** + `cause` never in the body, for both
      `route.ts` and `[id]/route.ts`.
- [x] `loadMoreProjectsAction` tested (validation / error→key / success shape / session forwarded).
- [x] Server-Action lifecycle coverage confirmed complete (create/rename/archive/restore/delete).
- [x] `projects-auth.spec.ts` e2e: the `(dashboard)` guard redirects the projects routes when
      unauthenticated.
- [x] `02-projects.md` R7 reworded to the transport split; **Acceptance Criteria** flipped;
      FT-020 marked complete; deferred gaps (rate-limit/CSRF, real-Postgres repo test) restated.
- [x] Test filenames audited against the convention (§ Commit 3); the suite already conforms —
      no renames (audit folded into Commit 2 rather than an empty commit).
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test`, `pnpm e2e` pass.

**Status: IMPLEMENTED — C1 + C2 done, gates green. Commit 3 folded into C2 (no renames). Pending commit.**

> **Next:** FT-020 complete after R7. Follow-ups tracked in `02-projects.md`: a shared HTTP
> rate-limiter + CSRF for `/api/projects`, a real-Postgres repository integration test, and the
> command/query `ProjectService` split — all deferred cross-cutting concerns, not FT-020 scope.
