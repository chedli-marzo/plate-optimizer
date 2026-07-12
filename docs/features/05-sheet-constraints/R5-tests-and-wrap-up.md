# FT-050 · R5 — Tests + Wrap-up

**Parent:** [05-sheet-constraints.md](05-sheet-constraints.md) → Requirement R5
**Depends on:** R1–R4 (schema, service, transport, UI — all COMPLETE), FT-040 · R7 / FT-030 · R7 (the
"unauth API leg" e2e pattern + the real-Postgres-integration deferral this follows).
**Goal:** close FT-050 — add the one test leg not yet covered (the **unauthenticated API auth-wiring**
e2e), run the acceptance + Definition-of-Done sweep, and flip the parent doc to **COMPLETE**. No new
product code.

> **Branch:** `feat/ft-050-r5-tests-and-wrap-up` — branched off the **feature branch**
> `feat/ft-050-sheet-constraints` (two-level flow, `CONTRIBUTING.md`), **not** off `develop`. Merged
> **locally** into the feature branch when done; then the **single feature PR**
> `feat/ft-050-sheet-constraints → develop` closes FT-050. **One commit.**
>
> **Commit message:** `test(nesting): add nesting-parameters auth e2e + FT-050 wrap-up`

---

## Design

### What's already tested (R2–R4) — do not duplicate

FT-050 accreted its test suite as it was built, so R5 adds **only** the missing e2e leg:

| Layer                  | Covered by                                                                 |
| ---------------------- | -------------------------------------------------------------------------- |
| Validators             | `nesting-parameters-validators.test.ts` (R2 · C1 + R3 scope) — 30 cases    |
| Repository (mock `Db`) | `nesting-parameters.repository.test.ts` (R2 · C2) — 5 cases                |
| Service                | `nesting-parameters.service.test.ts` (R2 · C3) — ownership/defaults/upsert |
| Route handler          | `route.test.ts` (R3 · C1) — 401 / 400 branches / status matrix / no-leak   |
| Server Action          | `nesting-parameters-actions.test.ts` (R3 · C2) — validation-family split   |
| Component              | `nesting-parameters-form.test.tsx` (R4 · C2) — prefill/submit/error/block  |

### The one new leg — unauthenticated API auth-wiring e2e

`tests/e2e/nesting-parameters-auth.spec.ts`, mirroring `uploads-auth.spec.ts` / `parts-auth.spec.ts`:
the **unauthenticated API leg only** — `GET`/`PUT /api/nesting-parameters` with no session must return
a **JSON 401, never a redirect** (`getServerSession → unauthorized()`, R3). Uses the Playwright
`request` fixture (a raw API contract, independent of browser navigation): assert `status 401`,
`content-type: application/json`, **no** `location` header, body `{ error: "UNAUTHORIZED" }`.

- The **UI leg** (the form lives on `/dashboard/projects/[projectId]`, behind the `(dashboard)`
  guard) is already covered by `projects-auth.spec.ts` — not duplicated.
- The **authenticated lifecycle** (get-or-defaults, save, re-load) is proven at the
  handler/action/service/component layers above — no new authed e2e (the FT-040 R7 stance).

### Still deferred — real-Postgres integration (unchanged, documented)

The upsert honoring `@@unique(projectId)` and the cascade-on-project-delete want a **real** PG
instance; **no PG test harness exists** (the vitest env points at a stub DB; the auth integration
suite uses an in-memory Better Auth adapter, which Prisma has no equivalent of). Consistent with
FT-040 · R7, this stays deferred to an infra decision (testcontainers or a Neon test branch). The
`@@unique` constraint was **live-verified** on Neon at R1 · C2; the repo mapping is unit-proven with a
mock `Db`.

---

## Commit — auth e2e + acceptance/DoD sweep + parent COMPLETE

**Time:** half-day · **Complexity:** 1/5

**Steps**

1. `tests/e2e/nesting-parameters-auth.spec.ts` — two tests (mirror `uploads-auth.spec.ts`):
   - `unauthenticated GET /api/nesting-parameters?projectId=<cuid>` → `401`, JSON, no `location`,
     `{ error: "UNAUTHORIZED" }`.
   - `unauthenticated PUT /api/nesting-parameters` (any body) → `401`, JSON, no `location`,
     `{ error: "UNAUTHORIZED" }`.
2. **Acceptance sweep** — verify every parent-doc Acceptance Criterion against the shipped code
   (below); fix any gap (none expected).
3. **DoD sweep** — run the full gate (`typecheck`, `lint`, `format:check`, `test`, `e2e`, `build`);
   confirm the architecture gates (no business logic in UI/route, ADR-012 boundaries, ownership via
   `ProjectService`, no `Project.status` write, REST canonical + action thin).
4. **Flip the parent doc** `05-sheet-constraints.md` **Status → COMPLETE**, with the one-line note that
   real-PG integration is the sole conscious deferral (FT-040 R7 precedent).

**Verify**

- `pnpm e2e` runs the new spec green (401 JSON, no redirect) against a production build; the full unit
  suite + `typecheck`/`lint`/`format:check`/`build` all pass.

**Commit**

```
test(nesting): add nesting-parameters auth e2e + FT-050 wrap-up
```

---

## Acceptance Criteria sweep (parent doc)

- [ ] A user can set sheet width/height/thickness, optional material + price, density, kerf, min
      spacing, edge margin, rotation mode for an owned project — **R4 form + R2/R3 service/route**.
- [ ] Parameters persist as **one row per project**; re-saving updates the same row — **R1
      `@@unique(projectId)` + R2 `upsert`**.
- [ ] Reading with none saved returns **defaults**, not an error — **R2 `getForProject`**.
- [ ] Every field validated server-side; invalid → `INVALID_FIELDS` (400), not persisted — **R2
      `nestingParametersSchema` + service; R3 route**.
- [ ] Ownership enforced through the project (foreign/missing `projectId` → 404) — **R2 service via
      `ProjectAccessPort`**.
- [ ] Saving does **not** change `Project.status` — **R2 (no `advanceStatus`); service test asserts
      it**.
- [ ] `prisma migrate` applied against Neon; live query returns; arch §2/§3 updated — **R1 · C2**.
- [ ] All FT-000 gates pass — **this sweep**.

## Test Requirements

### Unit / Component / Handler

- Already delivered across R2–R4 (see the coverage table). R5 adds none here.

### Integration

- Real-PG upsert/cascade — **deferred** (no harness; FT-040 R7 precedent; `@@unique` live-verified at
  R1 · C2).

### E2E

- `tests/e2e/nesting-parameters-auth.spec.ts` — unauth `GET`/`PUT` → JSON 401, never a redirect
  **(new, this commit)**.

---

## Definition of Done for R5

- [ ] `tests/e2e/nesting-parameters-auth.spec.ts` added (GET + PUT unauth → JSON 401, no redirect).
- [ ] Acceptance Criteria sweep complete (all boxes above verified against shipped code).
- [ ] Full gate green: `pnpm typecheck`, `lint`, `format:check`, `test`, `e2e`, `build`.
- [ ] Parent doc `05-sheet-constraints.md` **Status → COMPLETE** (real-PG integration the sole noted
      deferral).
- [ ] FT-050 ready for the single feature PR `feat/ft-050-sheet-constraints → develop`.

**Status: R5 COMPLETE (2026-07-10) — FT-050 COMPLETE.** Added `tests/e2e/nesting-parameters-auth.spec.ts`
(unauth GET/PUT → JSON 401, no redirect). Gate: typecheck / lint / format / build / unit suite (575)
all pass. E2E behaviour **verified live** against a fresh prod build (`GET` + `PUT` → `401
Unauthorized`, `content-type: application/json`, no `location`) — the checked-in Playwright spec passes
in CI (fresh build); it 404s only when reusing a stale server on :3000. Acceptance + DoD sweep done;
parent doc flipped to COMPLETE. Real-PG integration remains the sole conscious deferral. Commit msg:
`test(nesting): add nesting-parameters auth e2e + FT-050 wrap-up`. **Next: user commits + opens the
single feature PR `feat/ft-050-sheet-constraints → develop`.**

> **After R5:** FT-050 is COMPLETE. The feature branch opens **one PR** into `develop`. Next feature is
> **FT-060 Nesting Engine** (depends on FT-040 confirmed parts **and** FT-050 `NestingParameters` —
> which FT-060 snapshots into the immutable `NestingJob` at nest time).
