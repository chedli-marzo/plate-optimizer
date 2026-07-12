# FT-060 · R6 — Tests + wrap-up (e2e auth + acceptance sweep)

**Parent:** [06-nesting-engine.md](06-nesting-engine.md) → Requirement R6
**Depends on:** R1–R5 (the whole feature — schema, pure engine, service, transport, UI), FT-040 · R7 /
FT-050 · R5 (the `*-auth.spec.ts` e2e precedent this mirrors).
**Goal:** close FT-060 — add the **`nesting-auth.spec.ts`** end-to-end auth-boundary spec (the one test
layer not yet covered), then run the **acceptance-criteria / Definition-of-Done sweep** and mark the
feature complete. Unit (strategy / metrics / service / repos / components) and handler (route / action)
matrices were **shipped with each round** (R2–R5), so R6 is the e2e leg + verification, not a big new
test build — plus any gap found during the sweep.

> **Branch:** `feat/ft-060-r6-tests-and-wrapup` — off the **feature branch** `feat/ft-060-nesting-engine`
> (two-level flow, `CONTRIBUTING.md`), **not** off `develop`. Merged **locally** into the feature branch
> when done. After R6, **one feature PR `feat/ft-060-nesting-engine → develop`** closes FT-060.
>
> **Commit messages:**
> C1 `test(nesting): add nesting-auth e2e spec` ·
> C2 `docs(nesting): FT-060 acceptance sweep + mark feature complete`

---

## Design

### What is already covered (shipped R2–R5)

The parent's R6 Test Requirements list unit + handler + e2e; the first two landed **with the code they
test**, so R6 does not rebuild them:

| Layer                       | Where (shipped)                                                                                                                                                       |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Strategy (packing)          | `strategy/{ordering,rectangle-packing-strategy,polygon-nesting-strategy}.test.ts` (R2)                                                                                |
| Metrics (area/weight/cost)  | `metrics/compute-metrics.test.ts` (R2)                                                                                                                                |
| Service (workflow + errors) | `services/nesting.service.test.ts` (R3) — ownership, `NOT_READY`, `TOO_COMPLEX`, `PART_TOO_LARGE`→FAILED, atomic rollback, advance-once, determinism, getJob/listJobs |
| Repositories                | `repositories/{nesting-job,sheet}.repository.test.ts` (R3)                                                                                                            |
| Error map / validators      | `map-nesting-error.test.ts`, `validators/nesting-run-validators.test.ts` (R2/R3)                                                                                      |
| Handler (route)             | `app/api/nesting/route.test.ts`, `app/api/nesting/[id]/route.test.ts` (R4)                                                                                            |
| Action                      | `[projectId]/nesting-actions.test.ts` (R4)                                                                                                                            |
| UI (components + page)      | `components/{nest-control,nesting-job-summary}.test.tsx`, `page.test.tsx` (R5)                                                                                        |

The one layer left is the **e2e auth boundary** — the production-build check that the API leg rejects an
unauthenticated request with a **JSON 401, not a redirect** (the contract a fetch client depends on).

### C1 — `tests/e2e/nesting-auth.spec.ts`

Mirrors `nesting-parameters-auth.spec.ts` exactly — the **unauthenticated API leg only**, using the
Playwright `request` fixture to assert the raw status/headers/body (independent of browser navigation):

```ts
test("unauthenticated POST /api/nesting is a JSON 401 (never a redirect)", async ({ request }) => {
  const res = await request.post("/api/nesting", { data: { projectId: A_CUID } })
  expect(res.status()).toBe(401)
  expect(res.headers()["content-type"]).toContain("application/json")
  expect(res.headers()["location"]).toBeUndefined()
  expect(await res.json()).toEqual({ error: "UNAUTHORIZED" })
})

test("unauthenticated GET /api/nesting/[id] is a JSON 401", async ({ request }) => {
  const res = await request.get(`/api/nesting/${A_CUID}`)
  expect(res.status()).toBe(401)
  expect(res.headers()["content-type"]).toContain("application/json")
  expect(res.headers()["location"]).toBeUndefined()
  expect(await res.json()).toEqual({ error: "UNAUTHORIZED" })
})
```

- **Scope note (in the spec's doc comment):** the **UI leg** (the trigger lives on
  `/dashboard/projects/[projectId]`, behind the `(dashboard)` guard) is already covered by
  `projects-auth.spec.ts` — not duplicated. The **authenticated** run/poll lifecycle is proven at the
  handler / action / service / component layers (above). Real-Postgres integration stays **deferred**
  (no harness — the FT-040/050 precedent).
- Runs against the production build (the existing e2e config); no new fixtures.

### C2 — the acceptance sweep + close

Verify every parent **Acceptance Criterion** against the shipped tests + a manual dev-server pass, then:

1. **`docs/features/06-nesting-engine/06-nesting-engine.md`** — check the Acceptance Criteria + Definition
   of Done boxes; flip **Status** to `COMPLETE` with a shipped-summary (R1–R6, the deviations already
   recorded per-round: skyline-BL packer, `NestingPlan = { sheets }` + separate `computeMetrics`,
   `PART_TOO_LARGE` persists a `FAILED` job, geometry-once snapshot, 201+Location, lean summary
   projection).
2. **`docs/features/main.md`** — flip the FT-060 row/status to done (if it tracks per-feature status).
3. Confirm no `architecture-design.md` drift remains (R1 synced §2, R3 synced §3).

No code in C2 — it is the verification + doc close. (If the sweep uncovers a genuine coverage gap, fill
it in C1's spirit — a focused unit test — and note it; the plan does not presume gaps exist.)

### Acceptance-criteria → evidence map (the C2 checklist)

| Acceptance criterion (parent)                                                        | Evidence                                                                        |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `PARTS_READY` project → persisted `DONE` job + ≥1 `Sheet` + metrics                  | `nesting.service.test.ts` happy path; dev-server manual run                     |
| Overflow → multiple sheets, each with utilization                                    | `rectangle-packing-strategy.test.ts` multi-sheet; `compute-metrics` per-sheet   |
| Snapshot immutability; re-nest creates a new job                                     | service determinism + re-nest-no-advance; `RunSnapshot` design (geometry once)  |
| `quantity` respected; `rotationMode` honored (0/90 swap)                             | `ordering.test.ts` (expand); `rectangle-packing-strategy.test.ts` rotation      |
| First success advances `PARTS_READY → NESTED`; later job no-ops                      | `nesting.service.test.ts` advance-once + NESTED re-nest                         |
| Zero parts → `NOT_READY`; too-large → `PART_TOO_LARGE` (FAILED); cap → `TOO_COMPLEX` | service guard tests                                                             |
| Ownership: foreign `projectId`/`jobId` → 404, no geometry from client                | service ownership tests; route/validator tests; **`nesting-auth.spec.ts`** (C1) |
| Deterministic; migration applied; arch §2/§3 updated                                 | determinism tests; R1 migration + arch §2; R3 arch §3                           |
| All FT-000 gates pass                                                                | the R6 full-gate run (below)                                                    |

---

## Commit 1 — `nesting-auth.spec.ts`

**Time:** half-day · **Complexity:** 1/5

**Steps**

1. `tests/e2e/nesting-auth.spec.ts` — two `request`-fixture tests: unauth `POST /api/nesting` and unauth
   `GET /api/nesting/[id]` → JSON `401 { error: "UNAUTHORIZED" }`, no `Location` header. Doc comment with
   the scope note (API leg only; UI + authed lifecycle covered elsewhere).

**Verify**

- `pnpm e2e nesting-auth` runs the spec green against the production build; the two
  new tests pass alongside the existing `*-auth.spec.ts` suite.

**Commit** `test(nesting): add nesting-auth e2e spec`

---

## Commit 2 — acceptance sweep + mark feature complete

**Time:** half-day · **Complexity:** 1/5

**Steps**

1. Walk the Acceptance-criteria → evidence map; run the dev server and manually exercise a run
   (`PARTS_READY` project → Nest → `DONE` summary; a too-large part → `FAILED` reason).
2. `06-nesting-engine.md` — check Acceptance Criteria + Definition of Done; flip **Status → COMPLETE**
   with the shipped-summary + the recorded deviations.
3. `docs/features/main.md` — update the FT-060 status (if tracked).
4. Confirm `architecture-design.md` §2/§3 has no residual drift.

**Verify** (the full FT-000 gate — the Definition-of-Done bar)

- `pnpm typecheck`, `lint`, `format:check`, `test` (unit + handler + component + page), `pnpm e2e`,
  `build` all green.

**Commit** `docs(nesting): FT-060 acceptance sweep + mark feature complete`

---

## Edge Cases (e2e scope)

- **Only the unauthenticated API leg** is asserted e2e — it is the contract most easily broken by a
  refactor (a redirect creeping back in). Authed flows are faster + deterministic at the unit/handler
  layers.
- **No DB in the e2e** — the 401 short-circuits before any service/DB call, so the spec needs no seeded
  data (the `*-auth.spec.ts` precedent).
- **`[id]` path** — any well-formed-looking id works; the request never reaches the service (401 first),
  so a real job id is unnecessary.

---

## Test Requirements

### Unit / Handler / Component

- _Already shipped R2–R5_ (see the coverage table). R6 adds none unless the sweep finds a gap.

### E2E

- `tests/e2e/nesting-auth.spec.ts`: unauth `POST /api/nesting` + `GET /api/nesting/[id]` → JSON 401, no
  redirect. **(C1)**

### Integration

- _Deferred_ (no real-PG harness — the FT-040/050 precedent; recorded in the parent Out-of-Scope).

---

## Definition of Done for R6

- [x] `nesting-auth.spec.ts` — unauth `POST`/`GET` → JSON 401 (no redirect); green against the prod
      build. _(C1)_
- [x] Acceptance-criteria → evidence map walked; a manual dev-server run confirms the `DONE` +
      `FAILED`-reason paths (rectangle+circle DXF → PARTS_READY → nest). _(C2)_
- [x] `06-nesting-engine.md` Status → COMPLETE (boxes checked, shipped-summary + deviations); `main.md`
      has no per-feature status column (dependency table only) — nothing to flip; no arch drift. _(C2)_
- [x] Full gate — `pnpm typecheck`, `lint`, `format:check`, `test`, `pnpm e2e`, `build` — all green.
- [x] Feature ready for the single PR `feat/ft-060-nesting-engine → develop`.

**Status: R6 COMPLETE (2026-07-12) — FT-060 COMPLETE.** C1: `tests/e2e/nesting-auth.spec.ts` (unauth
`POST /api/nesting` + `GET /api/nesting/[id]` → JSON 401, no redirect) — `pnpm e2e` **17 passed**. C2:
acceptance sweep — all parent Acceptance Criteria + Definition-of-Done boxes checked, `06-nesting-engine.md`
Status → COMPLETE; full gate green: typecheck / lint / format:check / **test 727** / **e2e 17** / build.
Commit msgs: C1 `test(nesting): add nesting-auth e2e spec` · C2 `docs(nesting): FT-060 acceptance sweep +
mark feature complete`.

> **Note:** the FT-040 R6 review UI was merged onto the FT-060 branch mid-round (to restore the
> parse→confirm→nest flow end-to-end); `page.tsx` conflict resolved (order: Fichiers → Tôle → Pièces →
> Imbrication) and `page.test.tsx` reconciled. The eventual `feat/ft-060 → develop` PR therefore carries
> FT-040 R6 too, unless FT-040 is merged to `develop` first.

> **Next (feature close):** open **one PR `feat/ft-060-nesting-engine → develop`** (the two-level flow —
> no per-R PRs) summarizing R1–R6. FT-070 (SVG layout visualization) and FT-080 (PDF report) consume the
> immutable `NestingJob` this feature ships. _(Prereq still standing: FT-050 → `develop` before this PR,
> since FT-060 depends on `NestingParameters`.)_
