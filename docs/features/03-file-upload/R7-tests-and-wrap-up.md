# FT-030 · R7 — Tests + wrap-up

**Parent:** [03-file-upload.md](03-file-upload.md) → Requirement R7
**Depends on:** R1–R6 (all implemented). FT-020 · R7 (e2e auth-wiring precedent:
`tests/e2e/projects-auth.spec.ts`, `auth.spec.ts`)
**Goal:** close FT-030 — add the **e2e auth-wiring** leg that the per-R docs deferred here, then do
the **acceptance / DoD sweep**: verify every FT-030 acceptance criterion against what was built, tick
the parent doc, and record what stays deferred (with the reason). No new feature code — R7 is the
verification-and-finalize requirement.

> **Branch:** `feat/ft-030-r7-tests-and-wrap-up` (off `develop`). One commit: the `uploads-auth`
> e2e spec + the parent-doc acceptance/DoD sweep.

> **Where the coverage already is (no double-assert).** Per the FT-020 · R7 rule — _test each
> transport where it is canonical_ — the substantive FT-030 behavior is **already** proven and does
> **not** get re-asserted here:
>
> - **Handlers** (`route.test.ts`) — multipart parse, 201/200/400/401/404/500 matrix, the
>   `{ uploaded, rejected }` body, mixed batch, foreign → 404, `cause` never in the body.
> - **Actions** (`upload-actions.test.ts`) — session-id forwarding, error→key, `revalidatePath`.
>   **Service** (`upload.service.test.ts`) — partial success, advance-only-when-`DRAFT`, orphan
>   cleanup, delete-any-status, list failure → `INTERNAL`.
> - **Validators / storage / repo / view / components** — their own unit + component suites (R3–R6).
>
> R7 adds only what none of those can cover: the **real unauthenticated HTTP/routing leg** against a
> production build.

---

## Design

### E2E scope — the unauthenticated leg only (FT-020 precedent)

Two legs, both requiring **no seeded user, no DB write, no `storageState`**:

1. **API — `POST`/`GET /api/uploads` unauthenticated → `401` JSON** (via Playwright's `request`
   fixture). This is the distinctly-new FT-030 surface: a fetch client hitting the upload route with
   no session must get a **JSON 401, not a redirect** (`getServerSession` → `unauthorized()`, R5) —
   the exact contract a redirect would break for a programmatic client.
2. **UI — the upload UI redirects to `/login` when unauthenticated.** The dropzone lives **on**
   `/dashboard/projects/[projectId]`, already behind the `(dashboard)` guard — so this leg is
   **already covered** by `projects-auth.spec.ts` ("a nested project route also redirects to
   /login"). R7 does **not** duplicate it; the new spec cross-references it in a comment so the
   coverage is discoverable, and focuses on the API leg the projects spec doesn't touch.

`tests/e2e/uploads-auth.spec.ts`:

```ts
import { expect, test } from "@playwright/test"

// FT-030 · R7. Unauthenticated API leg only — the UI leg (upload dropzone on
// /dashboard/projects/[projectId]) is already covered by projects-auth.spec.ts (the (dashboard)
// guard). The authenticated lifecycle is proven at the handler/action/service layers.

const A_CUID = "clh1234567890abcdefghijkl"

test("unauthenticated POST /api/uploads is a JSON 401 (never a redirect)", async ({ request }) => {
  const res = await request.post("/api/uploads", { multipart: { projectId: A_CUID } })
  expect(res.status()).toBe(401)
  expect(res.headers()["content-type"]).toContain("application/json") // JSON, not an HTML error page
  expect(res.headers()["location"]).toBeUndefined() // and not a redirect
  expect(await res.json()).toEqual({ error: "UNAUTHORIZED" })
})

test("unauthenticated GET /api/uploads is a JSON 401", async ({ request }) => {
  const res = await request.get(`/api/uploads?projectId=${A_CUID}`)
  expect(res.status()).toBe(401)
  expect(res.headers()["content-type"]).toContain("application/json")
  expect(res.headers()["location"]).toBeUndefined()
  expect(await res.json()).toEqual({ error: "UNAUTHORIZED" })
})
```

> **Why `request`, not `page`.** This is an **API contract, not a browser-navigation contract**.
> The `request` fixture exercises the route directly and lets the test assert the **actual HTTP
> status, `Content-Type`, and JSON body** the API returns, independent of browser navigation — a
> `page`-based test would exercise navigation semantics rather than the API itself. Asserting the
> JSON body + absence of a `Location` header also guards against the endpoint ever accidentally
> becoming a redirecting (browser-navigation) route instead of the documented JSON `401`.

### Acceptance / DoD sweep

Walk the parent doc's **Acceptance Criteria** and **Definition of Done** against the shipped code;
tick what's done, and for each unticked item record the reason + where it's deferred. Update the
parent doc's status header to **Implemented**. No implementation changes are made during the sweep —
it only reconciles the documentation with the shipped behavior.

---

## Commit — e2e auth-wiring spec + parent-doc sweep

**Steps**

1. `tests/e2e/uploads-auth.spec.ts` — the two API-leg tests above.
2. `docs/features/03-file-upload/03-file-upload.md` — tick Acceptance Criteria + Definition of Done;
   flip the status header to **Implemented (R1–R7)**; confirm the Deferred list is accurate.
3. Confirm the full gate set green, including `pnpm e2e`.

**Verify** `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test`, `pnpm build`, `pnpm e2e`.

**Commit** `test(uploads): add unauthenticated /api/uploads e2e + FT-030 wrap-up`

---

## Test Requirements

### E2E (Playwright, production build)

- `POST /api/uploads` unauthenticated → **401 `{ error: "UNAUTHORIZED" }`** (JSON, not a redirect).
- `GET /api/uploads` unauthenticated → **401 `{ error: "UNAUTHORIZED" }`**.
- _(Already covered, not duplicated)_ the upload UI's `/dashboard/projects/[projectId]` → `/login`
  when unauthenticated — `projects-auth.spec.ts`.

### Everything else — already covered (R3–R6), asserted where canonical

No new unit/handler/action tests in R7 (they live with the code they cover). R7 is the e2e leg + the
sweep. The current suite spans unit, handler, action, component, and e2e coverage (exact count per CI).

---

## Deferred (documented, not silently skipped)

Carried from the parent doc's Out-of-Scope / Security, restated so R7 closes FT-030 honestly:

- **Real R2 integration** (live bucket round-trip) — no live-storage harness in FT-030; the R2
  driver is unit-tested against a stubbed `S3Client.send`. First integration target for a CI storage
  harness.
- **Authenticated upload/delete e2e** — the lifecycle is proven at the handler/action/service layer;
  authenticated Playwright infra (seeded verified user + `storageState`) is not built (FT-020
  precedent). If justified later it lives in a sibling `uploads-lifecycle.spec.ts`.
- **Rate-limiting + CSRF for `/api/uploads`** — the highest-priority endpoint for the first shared
  limiter (parent doc Security); a cross-cutting concern, deferred.
- **Real-Postgres repository test** — the repo is unit-tested with a mocked `Db`; a Testcontainers/
  Neon-branch integration test is deferred with the storage harness.
- **Presigned direct-to-R2, streaming/resumable, AV scanning, non-DXF formats, download** — parent
  doc Out-of-Scope.

---

## Definition of Done for R7

- [x] `tests/e2e/uploads-auth.spec.ts` — `POST`/`GET /api/uploads` unauthenticated → JSON `401`
      (+ `content-type` JSON and no `Location` header).
- [x] Parent doc Acceptance Criteria + Definition of Done ticked; status → **Implemented (R1–R7)**;
      Deferred list confirmed accurate.
- [x] Full gate set green: `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test`,
      `pnpm build`, `pnpm e2e`.

**Status: R7 COMPLETE — `uploads-auth.spec.ts` (2 e2e tests green) + parent-doc acceptance/DoD sweep.
FT-030 complete (R1–R7). Next: FT-040 (parse stored files into parts).**

> **Next:** FT-030 complete — ready for **FT-040** (parse the stored `UPLOADED` files into parts).
