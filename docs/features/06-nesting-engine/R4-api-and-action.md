# FT-060 · R4 — API route + Server Action (thin transport over `NestingService`)

**Parent:** [06-nesting-engine.md](06-nesting-engine.md) → Requirement R4
**Depends on:** R3 (`nestingService` — the wired `run`/`getJob`/`listJobs` singleton + `NestingError` +
`nestingErrorPresentation` + `runNestingSchema`/`jobIdSchema`), FT-020 · R4 (the thin-transport contract

- `PROJECT_ROUTES.detail`), FT-040 · R5 (the parts route + `parts-actions.ts` precedent this mirrors).
  **Goal:** the **HTTP + dashboard surface** — `POST /api/nesting` (run a job) and `GET /api/nesting/[id]`
  (poll a job), plus a `runNestingAction` Server Action for the project-detail trigger (R5). All **thin
  transport**: authenticate → validate → call `nestingService` → map the `Result`. No business logic (it
  all lives in the R3 service); no HTTP self-call from the action (it calls the same service).

> **Branch:** `feat/ft-060-r4-nesting-api` — off the **feature branch** `feat/ft-060-nesting-engine`
> (two-level flow, `CONTRIBUTING.md`), **not** off `develop`. Merged **locally** into the feature branch
> when done (no per-R PR). Each section is **one commit**.
>
> **Commit messages:**
> C1 `feat(nesting): add POST /api/nesting + GET /api/nesting/[id] routes` ·
> C2 `feat(nesting): add runNestingAction dashboard server action`

---

## Design

### The FT-040 R5 shape, applied to nesting

Routes are the **canonical HTTP surface**; the Server Action is a **dashboard adapter over the same
service** (no duplicated logic, no in-process HTTP self-call — the `projects`/`parts` precedent). Every
handler: `getServerSession` → `unauthorized()` (a JSON 401, never a redirect — a fetch client can't
follow one); Zod-validate the body/params → `badRequest()`; call `nestingService`; map a `NestingError`
through `nestingErrorPresentation` to `{ error: <code> }` at its status. `runtime = "nodejs"` (Prisma +
the packer) and `dynamic = "force-dynamic"` (the session read makes every response dynamic).

`modules/nesting` already ships everything the transport needs (R3): the wired `nestingService`, the
validators (`runNestingSchema`, `jobIdSchema`), and `nestingErrorPresentation`. R4 adds **only** the
framework entry points + the one-place response mapping.

### C1 — `app/api/nesting/http.ts` (the shared response mapping)

Mirrors `app/api/parts/http.ts` / `app/api/projects/http.ts` — the status/body mapping in one place so
`route.ts` never builds a response inline:

```ts
// app/api/nesting/http.ts
export const unauthorized = (): NextResponse =>
  NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 })

export const badRequest = (): NextResponse =>
  NextResponse.json({ error: "VALIDATION" }, { status: 400 })

/** Parse a JSON body; a non-JSON / wrong-Content-Type body throws → the caller returns badRequest(). */
export const readJson = async (request: Request): Promise<unknown> => request.json()

export const nestingErrorResponse = (error: NestingError): NextResponse => {
  const { status } = nestingErrorPresentation[error.code]
  if (status >= 500) logger.error(error.cause ?? new Error(`nesting error: ${error.code}`))
  return NextResponse.json({ error: error.code }, { status })
}
```

`cause` is logged **only on 5xx** (a normal 4xx client outcome isn't a fault) and **never sent** — no
internal detail leak (the parent security model).

### C1 — `POST /api/nesting` (run a job)

```ts
// app/api/nesting/route.ts
export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export const POST = withRequestContext(async (request: Request): Promise<NextResponse> => {
  const session = await getServerSession()
  if (!session) return unauthorized()

  let body: unknown
  try {
    body = await readJson(request)
  } catch {
    return badRequest()
  }

  const parsed = runNestingSchema.safeParse(body)
  if (!parsed.success) return badRequest()

  const result = await nestingService.run(session.user.id, parsed.data.projectId)
  if (!result.ok) return nestingErrorResponse(result.error)

  // 201 Created — a run persists a NestingJob resource with its own poll URL (contrast the parse route's
  // 200: a parse is an operation, not a resource). Location points at the poll endpoint.
  return NextResponse.json(result.value, {
    status: 201,
    headers: { Location: `/api/nesting/${result.value.job.id}` },
  })
})
```

- The client supplies **only** `{ projectId }` — no geometry, no parameters, no `userId` (the session
  is authoritative; `runNestingSchema.strip()` drops any extra field). Parts + parameters are read
  server-side by the service.
- The response body is the `NestingResult` aggregate `{ job, sheets }` (the R3 shape).
- **Status map** (via `nestingErrorPresentation`): `NOT_FOUND → 404` (foreign/missing project),
  `NOT_READY → 409` (no confirmed parts), `PART_TOO_LARGE → 422` (a FAILED job was persisted for audit;
  the response is still the error), `TOO_COMPLEX → 413` (over the part-count cap), `INTERNAL → 500`.

### C1 — `GET /api/nesting/[id]` (poll a job)

```ts
// app/api/nesting/[id]/route.ts
type RouteContext = { params: Promise<{ id: string }> } // params is a Promise in Next 16

export const GET = withRequestContext(
  async (_request: Request, ctx: RouteContext): Promise<NextResponse> => {
    const session = await getServerSession()
    if (!session) return unauthorized()

    const parsed = jobIdSchema.safeParse(await ctx.params)
    if (!parsed.success) return badRequest()

    const result = await nestingService.getJob(session.user.id, parsed.data.id)
    if (!result.ok) return nestingErrorResponse(result.error)
    return NextResponse.json(result.value) // 200 — { job, sheets }
  },
)
```

The poll endpoint exists so the **future async (Inngest) path is a drop-in** (parent Execution Model): in
the sync MVP the job is already `DONE`/`FAILED` when `POST` returns, but a client may still `GET` it by
id. A foreign/missing job is `404` (the service owner-checks `job.projectId` — non-enumerating).

### C2 — `runNestingAction` (the dashboard trigger)

`app/(dashboard)/dashboard/projects/[projectId]/nesting-actions.ts` — colocated with the detail page,
alongside `parts-actions.ts` / `nesting-parameters-actions.ts` / `upload-actions.ts`:

```ts
"use server"

export type RunNestingResult =
  | { readonly ok: true; readonly job: NestingJobView; readonly sheets: readonly SheetView[] }
  | { readonly ok: false; readonly error: string }

export async function runNestingAction(input: { projectId: string }): Promise<RunNestingResult> {
  const session = await requireUser() // may redirect to /login — intentionally outside try/catch

  const parsed = runNestingSchema.safeParse(input)
  if (!parsed.success)
    return { ok: false, error: parsed.error.issues[0]?.message ?? "errors.generic" }

  try {
    const result = await nestingService.run(session.user.id, parsed.data.projectId)
    if (!result.ok) {
      logger.warn("nesting run rejected", {
        event: "nesting_run_rejected",
        userId: session.user.id,
      })
      return { ok: false, error: nestingErrorPresentation[result.error.code].key }
    }
    revalidatePath(PROJECT_ROUTES.detail(parsed.data.projectId)) // R5 job summary re-renders
    logger.info("nesting run", {
      event: "nesting_run",
      userId: session.user.id,
      sheets: result.value.sheets.length,
    })
    return { ok: true, job: result.value.job, sheets: result.value.sheets }
  } catch (error) {
    logger.error(
      "nesting run failed",
      { event: "nesting_run_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown nesting run error"),
    )
    return { ok: false, error: "errors.generic" }
  }
}
```

- **Two key families, never mixed (the `projects`/`parts` precedent — "validation-family split Option
  B"):** a **Zod** failure returns the failing issue's message (a `validation.*` key); a service
  **`NestingError`** returns `nestingErrorPresentation[code].key` (an `errors.*` key). Both resolve under
  the `nesting` i18n namespace, wired in R5.
- The action never sees a client user id — always the **session** user. It returns the `NestingResult`
  so R5 can render the fresh job optimistically; `revalidatePath` also refreshes the server-rendered
  detail so a reload shows the same latest job.
- **No `GET`/`listJobs` action** — the project-detail page (a Server Component, R5) reads the latest job
  through the service directly at render; an action is only needed for the mutation (the run).

### Module layout (after R4)

```text
src/app/api/nesting/http.ts                    # C1 — unauthorized / badRequest / readJson / nestingErrorResponse
src/app/api/nesting/route.ts                   # C1 — POST (run) (+ route.test.ts)
src/app/api/nesting/[id]/route.ts              # C1 — GET (poll) (+ [id]/route.test.ts)
src/app/(dashboard)/dashboard/projects/[projectId]/nesting-actions.ts   # C2 — runNestingAction (+ .test.ts)
```

Nothing new in `modules/nesting` — R4 is transport only.

---

## Commit 1 — `POST /api/nesting` + `GET /api/nesting/[id]`

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `app/api/nesting/http.ts` — `unauthorized`, `badRequest`, `readJson`, `nestingErrorResponse`
   (`nestingErrorPresentation`; log 5xx only; `{ error: code }`).
2. `app/api/nesting/route.ts` — `POST` (Design above): `runtime`/`dynamic`, session → validate
   `runNestingSchema` → `nestingService.run` → **201 + Location** or `nestingErrorResponse`.
3. `app/api/nesting/[id]/route.ts` — `GET`: `jobIdSchema` on `await ctx.params` → `nestingService.getJob`
   → 200 or `nestingErrorResponse`.

**Verify** (handler unit — `route.test.ts`, `[id]/route.test.ts`; mock `getServerSession` +
`nestingService`, the `parts/route.test.ts` precedent)

- **Unauth:** no session → `401 { error: "UNAUTHORIZED" }` (both routes); the service is never called.
- **Bad body:** non-JSON `POST` body → `400`; malformed `projectId`/`id` → `400` (service not called).
- **POST success:** `run` ok → `201`, `Location: /api/nesting/{id}`, body `{ job, sheets }`.
- **GET success:** `getJob` ok → `200`, body `{ job, sheets }`.
- **Error mapping:** each `NestingErrorCode` → its status (`NOT_FOUND 404`, `NOT_READY 409`,
  `PART_TOO_LARGE 422`, `TOO_COMPLEX 413`, `INTERNAL 500`); body `{ error: <code> }`; no `cause` leak.

**Commit** `feat(nesting): add POST /api/nesting + GET /api/nesting/[id] routes`

---

## Commit 2 — `runNestingAction` Server Action

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `[projectId]/nesting-actions.ts` — `"use server"`; `runNestingAction({ projectId })` (Design above):
   `requireUser` → `runNestingSchema` → `nestingService.run` → map (validation vs `errors.*` families) →
   `revalidatePath(PROJECT_ROUTES.detail)` → return `{ ok, job, sheets }` / `{ ok:false, error }`.

**Verify** (action unit — `nesting-actions.test.ts`; mock `requireUser` + `nestingService`, the
`parts-actions.test.ts` precedent)

- **Validation family:** a malformed `projectId` → `{ ok:false, error: "validation.idInvalid" }`; the
  service is not called.
- **Error family:** a service `NestingError` → `{ ok:false, error: nestingErrorPresentation[code].key }`.
- **Success:** ok → `{ ok:true, job, sheets }`; `revalidatePath(detail)` called once.
- **Throw:** an unexpected throw → `{ ok:false, error: "errors.generic" }` (logged).

**Commit** `feat(nesting): add runNestingAction dashboard server action`

---

## Edge Cases

- **Unauthenticated** — routes return a JSON `401` (fetch-friendly); the action's `requireUser` redirects
  to `/login` (a navigation context). Both never reach the service.
- **Non-JSON / wrong Content-Type `POST` body** → `400` (a distinct branch from a well-formed body that
  fails the schema).
- **Extra client fields** (`userId`, `parameters`, geometry) → dropped by `runNestingSchema.strip()`;
  never forwarded — the session user + server-read parts/params are authoritative.
- **Foreign/missing `projectId` (run) or `id` (poll)** → `404` (the service, non-enumerating).
- **`PART_TOO_LARGE`** → `422` with `{ error: "PART_TOO_LARGE" }` — a FAILED job was persisted (R3), but
  the transport response is the error.
- **`TOO_COMPLEX`** → `413` (over the cap); never hangs.
- **Concurrent runs** → each `POST` creates its own job (the parent's no-dedup rule); the transport does
  nothing special.

---

## Test Requirements

### Unit / Handler

- `app/api/nesting/route.ts` (`POST`) + `app/api/nesting/[id]/route.ts` (`GET`): auth `401`, validation
  `400`, success `201`+`Location` / `200`, full `NestingErrorCode` → status matrix, no `cause` leak.
  **(C1)**
- `[projectId]/nesting-actions.ts`: validation-key vs `errors.*`-key families, success shape +
  `revalidatePath`, generic-on-throw. **(C2)**

### Integration

- _None._ Transport over the R3 service (unit-tested with fakes); no new DB access.

### E2E

- _Deferred to R6_ — `nesting-auth.spec.ts` (unauth `POST`/`GET` → JSON `401`), alongside the other
  FT-060 e2e. R4 ships the routes the spec will hit.

---

## Definition of Done for R4

- [x] `app/api/nesting/http.ts` — `unauthorized`/`badRequest`/`readJson`/`nestingErrorResponse`
      (5xx-only logging, no `cause` leak). _(C1)_
- [x] `POST /api/nesting` — thin: session → `runNestingSchema` → `nestingService.run` → `201` +
      `Location` (`{ job, sheets }`) or mapped error; `runtime = "nodejs"`. _(C1)_
- [x] `GET /api/nesting/[id]` — thin: session → `jobIdSchema` (`await ctx.params`) →
      `nestingService.getJob` → `200` or mapped error. _(C1)_
- [x] `runNestingAction` — `requireUser` → validate → `nestingService.run` → validation/`errors.*`
      split → `revalidatePath(detail)`; returns `{ ok, job, sheets }`. _(C2)_
- [x] No business logic in routes/action (all in the R3 service); no HTTP self-call; the client supplies
      only the id. _(architecture gates)_
- [x] `pnpm typecheck`, `lint`, `format:check`, `test`, `build` pass.

**Status: R4 COMPLETE (2026-07-11).** C1: `app/api/nesting/http.ts` (`unauthorized`/`badRequest`/
`readJson`/`nestingErrorResponse`) + `POST /api/nesting` (session → `runNestingSchema` → `run` → **201 +
`Location: /api/nesting/{id}`**, body `{ job, sheets }`) + `GET /api/nesting/[id]` (`jobIdSchema` on
`await ctx.params` → `getJob` → 200). C2: `[projectId]/nesting-actions.ts` `runNestingAction` (`requireUser`
→ `runNestingSchema` → `run` → validation/`errors.*` split → `revalidatePath(detail)` → `{ ok, job,
sheets }`). Build registers `ƒ /api/nesting` + `ƒ /api/nesting/[id]`. Full gate green: typecheck / lint /
format:check / test (**664**, +18) / build. Commit msgs: C1 `feat(nesting): add POST /api/nesting + GET
/api/nesting/[id] routes` · C2 `feat(nesting): add runNestingAction dashboard server action`.

> **Implementation notes:** (1) `POST` returns **201 + `Location`** (a run persists a `NestingJob`
> resource with a poll URL) — deliberately unlike the parse route's 200. (2) response shape `{ job, sheets }`
> for both `POST` and `GET` (the `NestingResult` aggregate). (3) no `listJobs` action — the R5 detail page
> (a Server Component) reads the latest job through the service at render; the action is only the mutation.
> (4) i18n messages for the emitted `errors.*`/`validation.*` keys land in R5.

> **Next:** R5 — the project-detail trigger UI (a **Nest** control gated on `PARTS_READY`, a run-pending
> state, and a latest-job metrics summary) + i18n (`nesting` namespace: the `errors.*`/`validation.*`
> keys these transports emit) + dark mode + responsive. **Full SVG layout visualization is FT-070**, not
> here.
