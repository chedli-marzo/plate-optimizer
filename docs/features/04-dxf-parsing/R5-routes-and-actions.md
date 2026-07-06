# FT-040 · R5 — API Route + Server Actions (transport)

**Parent:** [04-dxf-parsing.md](04-dxf-parsing.md) → Requirement R5
**Depends on:** R4 (`ParseService` + `partErrorPresentation` + `confirmPartFieldsSchema`), FT-030 · R5
(the route/`http.ts` pattern this mirrors), FT-020 · R4 (the Server Action pattern), FT-010
(`getServerSession`/`requireUser`)
**Goal:** the **thin transport layer** over `parseService` — the canonical REST surface
(`POST /api/parts/parse`, `GET /api/parts`) and the dashboard Server Actions (parse / confirm / edit /
delete). Each does only **authenticate → validate well-formedness → call the service → map the
`Result`**. **No business logic** (ownership, the status machine, the transaction all live in R4);
**no UI** (that's R6).

> **Branch:** `feat/ft-040-r5-routes-and-actions` (off `develop`; per `CONTRIBUTING.md`). Each section
> is **one commit** — self-contained, leaves the repo working.

> No migration, no new dependency, no env change. New: request validators (parse body + list query +
> id params), the `app/api/parts/http.ts` response mapper, two route files, and the dashboard actions.
> Reuses R4's `confirmPartFieldsSchema` + `partErrorPresentation` (single source of truth — the
> transport never decides business rules or HTTP semantics itself; both come from the shared
> presentation map and the service `Result`).

---

## Design

### Boundary map — where R5 sits

```text
client / dashboard
   │  POST /api/parts/parse {fileId}        GET /api/parts?fileId=|projectId=
   │  parseAction / confirmPartAction / updateConfirmedPartAction / deleteConfirmedPartAction
   ▼
R5 transport ── authenticate (session.user.id, NEVER client userId) ── validate (Zod, well-formedness)
   │                                                                    ── map Result → HTTP / action key
   ▼
parseService (R4)  ── ownership · lock · parse · detect · atomic persist · confirm/edit/delete/list
```

Every method takes `userId` from the **session**, never from the client. The service already
owner-checks (missing/foreign → `NOT_FOUND`), so the transport adds no authorization — it authenticates
and shapes I/O only. Mirrors `app/api/uploads/route.ts` + `dashboard/projects/actions.ts` exactly.

### 1. Request validators (`modules/parts/validators`)

Extends R4's `part-validators.ts` (payload rules, one home; the transport imports, never re-defines).
All ids are cuids (`@default(cuid())`, R1) — validated **before** any service/DB round-trip, keeping
every external input Zod-checked.

```ts
const cuid = z.cuid({ message: "validation.idInvalid" })

/** Readability helper for the list scope: true iff exactly one of the two is present. */
const exactlyOne = (a: unknown, b: unknown): boolean => (a === undefined) !== (b === undefined)

// POST /api/parts/parse body — the route needs only the fileId (returns JSON, no revalidation).
export const parseRequestSchema = z.object({ fileId: cuid }).strip()

// AS BUILT: parseAction takes { projectId, fileId } — projectId is for revalidatePath ONLY (the
// service derives the file's real project from fileId + owner-checks it; a cache hint, not auth input).
export const parseActionSchema = z.object({ projectId: cuid, fileId: cuid }).strip()

// GET /api/parts — EXACTLY ONE of fileId (→ detected) / projectId (→ confirmed). Both/neither → 400.
export const partsListQuerySchema = z
  .object({ fileId: cuid.optional(), projectId: cuid.optional() })
  .strip()
  .refine((q) => exactlyOne(q.fileId, q.projectId), { message: "validation.listScope" })

// Action id params (confirm/edit/delete). Fields reuse R4's confirmPartFieldsSchema.
export const confirmPartParamsSchema = z.object({ projectId: cuid, detectedPartId: cuid }).strip()
export const confirmedPartRefSchema = z.object({ projectId: cuid, id: cuid }).strip()
```

- **`.strip()` everywhere** (the project precedent) — any extra client field (a `userId`, a `polygon`,
  a `status`) is dropped, never forwarded. Reinforces "client never supplies geometry/identity".
- **The GET scope is exclusive-or** — `fileId` lists **detected** parts (for a file), `projectId` lists
  **confirmed** parts (for a project). One route, two read shapes, discriminated by which param is
  present; supplying both or neither is a `400` (a well-formedness error, before the service).
- **The two response shapes intentionally differ** — `{ detected: DetectedPartView[] }` vs
  `{ confirmed: ConfirmedPartView[] }` — **because the underlying resources are genuinely different
  DTOs** (parser-owned vs user-owned snapshots). Distinct keys make the response self-documenting and
  force the consumer to acknowledge which it asked for; do **not** "simplify" to a single `items` key
  (that would erase the type distinction at the wire). Flagged so a later refactor doesn't collapse it.

### 2. HTTP response mapper (`app/api/parts/http.ts`)

Mirrors `app/api/uploads/http.ts` — the status/body mapping in one place so `route.ts` never builds a
response inline. A `PartError` becomes `{ error: <code> }` at the status from `partErrorPresentation`;
the `cause` is **logged (5xx only), never sent** (no internal detail leaks).

```ts
export const unauthorized = () => NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 })
export const badRequest = () => NextResponse.json({ error: "VALIDATION" }, { status: 400 })
export const partErrorResponse = (error: PartError): NextResponse => {
  const { status } = partErrorPresentation[error.code]
  if (status >= 500) logger.error(error.cause ?? new Error(`part error: ${error.code}`))
  return NextResponse.json({ error: error.code }, { status })
}
```

The body carries the **code** (`NOT_FOUND`/`ALREADY_PARSING`/…), not a message — the client maps it to
an i18n string (the `parts` namespace), same as uploads/projects. `409`/`413`/`422` come straight from
the presentation map (no inline status literals in the route).

### 3. Routes (`app/api/parts`)

Both `runtime = "nodejs"` (Prisma + the DXF parser) and `dynamic = "force-dynamic"` (the session read
makes every response dynamic), wrapped in `withRequestContext` (the FT-030 precedent for request-scoped
logging).

**`POST /api/parts/parse/route.ts`** — the parse trigger:

1. `getServerSession()` → `null` ⇒ `unauthorized()` (JSON `401`, never a redirect — a fetch client
   can't follow one).
2. `await request.json()` (guard a malformed body → `badRequest()`), `parseRequestSchema.safeParse`
   → `badRequest()` on failure.
3. `parseService.parse(session.user.id, fileId)` → `partErrorResponse(error)` on failure.
4. Success ⇒ `NextResponse.json({ detected, warnings }, { status: 200 })`. **`200`, not `201`** — a
   parse is an _operation_, not a resource creation; an empty-but-readable DXF (`detected: []` +
   warnings) is still a `200` success (parent: empty is not an error).

**`GET /api/parts/route.ts`** — the read surface:

1. `getServerSession()` → `unauthorized()`.
2. `partsListQuerySchema.safeParse(searchParams)` → `badRequest()` (incl. both/neither → 400).
3. `fileId` present ⇒ `parseService.listDetected(userId, fileId)` → `{ detected }`; else `projectId`
   ⇒ `parseService.listConfirmed(userId, projectId)` → `{ confirmed }`. Map errors via
   `partErrorResponse`.

**Response bodies return the R4 views directly** (`DetectedPartView[]` / `ConfirmedPartView[]`) — flag
below. `Date` fields serialize to ISO strings via `NextResponse.json` (standard).

### 4. Dashboard Server Actions (`app/(dashboard)/dashboard/projects/[projectId]/parts-actions.ts`)

`"use server"`, co-located with the R6 review page. App-glue only: `requireUser()` (redirects to
`/login` when unauthenticated — **outside** the try/catch, the projects precedent), validate (the
shared Zod), delegate to `parseService`, map an error to a key, `revalidatePath` the project detail,
and turn an unexpected throw into `errors.generic`. Returns discriminated results
(`{ ok: true, … } | { ok: false, error: <i18n key> }`), never HTTP.

**Two error sources, two key families (Option B — the `projects` precedent; do not mix):**

- **Action-level Zod failure → the failing issue's message, which _is_ a `validation.*` i18n key**
  (`parsed.error.issues[0]?.message ?? "errors.generic"`) — field-level specificity so the R6 form can
  highlight the offending field (`validation.idInvalid`, `validation.quantityMin`, …). This is the
  first gate: bad input never reaches the service.
- **Service `PartError` → `partErrorPresentation[code].key`** (`errors.notFound`, `errors.parseFailed`,
  …). The service's `INVALID_FIELDS → errors.invalidFields` is **defense-in-depth** — reached only if
  bad fields somehow bypass the action's Zod (they don't, since the action validates with the _same_
  `confirmPartFieldsSchema`); the service still validates because it can't trust callers (R4). So a
  normal action returns a `validation.*` key for bad input and an `errors.*` key for a service outcome —
  never collapsing all validation to one generic token, never mixing the two families.

- **`parseAction({ projectId, fileId })`** — **flag: this extends the parent's literal list** (which
  named parse only as a route). Rationale: the R6 "Parse / Re-parse" button should use a Server Action,
  not a client `fetch` of our own `POST /api/parts/parse` (the `loadMoreProjectsAction` precedent — no
  HTTP self-call from the dashboard). **The REST route remains the canonical HTTP interface;
  `parseAction` exists only as the dashboard transport adapter and delegates directly to
  `parseService.parse` — it never calls the route.** No duplicated logic. Returns
  `{ ok: true, detected, warnings } | { ok: false, error }`; revalidates the project detail so the
  file's new status/parts render. **As built: takes `{ projectId, fileId }` (`parseActionSchema`) —
  `projectId` feeds `revalidatePath` only; the service still owner-checks via `fileId`.**
- **`confirmPartAction({ projectId, detectedPartId, ...fields })`** — validate params
  (`confirmPartParamsSchema`) + fields (`confirmPartFieldsSchema`); `parseService.confirmPart`;
  revalidate. Returns `{ ok: true, id } | { ok: false, error }`.
- **`updateConfirmedPartAction({ projectId, id, ...fields })`** — `confirmedPartRefSchema` + fields;
  `parseService.updateConfirmedPart`; revalidate.
- **`deleteConfirmedPartAction({ projectId, id })`** — `confirmedPartRefSchema`;
  `parseService.deleteConfirmedPart`; revalidate.

**Reads are not actions.** R6 (RSC) reads detected/confirmed by calling `parseService` **directly**
server-side (no action, no self-fetch); the `GET /api/parts` route is the canonical surface for any
external/client-side read. (Same split as projects: the page reads via the service; the route is the
API.)

### Deliberate decisions (flag)

- **Return R4 views directly on the read paths** (`DetectedPartView`/`ConfirmedPartView`), rather than a
  new `toXApiView` mapper (the `toUploadedFileView` pattern). The views are already domain read-models
  with **no secrets** (no storage key, no owner column — `polygon`, `boundingBox`, `handle`, `type`,
  `id`, timestamps are all safe to expose). Adding a mapper would be indirection with nothing to hide.
  _(Alternative: an explicit API-view mapper for a decoupled wire contract — rejected as YAGNI; revisit
  if the wire shape must diverge from the view. `Date → ISO` is the only transform, and `NextResponse.
json` / action serialization handle it.)_
- **`parseAction` in addition to the route** — deviation from the parent's literal "parse = route",
  justified above (no dashboard self-fetch). Flagged so it's a conscious extension, not scope creep.
- **i18n message entries deferred to R6.** The actions/route return **keys** (`errors.*`) and warning
  **codes** (`UNSUPPORTED_ENTITY`/…); the `parts` namespace `en`/`fr` JSON entries land with the UI
  that renders them (R6). Stable keys now, translations when surfaced. _(Flag — an action returning a
  key with no backing entry yet is inert until R6; consistent with the transport-before-UI split.)_
- **No rate limiting** — parent flags parse as a strong first candidate but explicitly defers it; not
  R5. Noted, not built.
- **REST canonical, actions are adapters** — the FT-020/030 policy: the same `parseService` underlies
  both; no action calls the route and no route calls an action; no HTTP self-call.

---

## Commit 1 — Request validators + `app/api/parts/http.ts`

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `modules/parts/validators/part-validators.ts` — add `parseRequestSchema`, `parseActionSchema`
   (`{ projectId, fileId }` — the action variant), `partsListQuerySchema` (exclusive-or refine),
   `confirmPartParamsSchema`, `confirmedPartRefSchema`; export from `validators/index.ts`. Reuse the
   existing `confirmPartFieldsSchema`.
2. `app/api/parts/http.ts` — `unauthorized`, `badRequest`, `partErrorResponse(error)` (status from
   `partErrorPresentation`; `cause` logged only on 5xx).

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm test`. Validator unit tests: `parseRequestSchema`
rejects a non-cuid; `partsListQuerySchema` accepts exactly one of fileId/projectId and rejects
both/neither.

**Commit** — `feat(parts): add parse/list request validators + parts API error mapper`

---

## Commit 2 — `POST /api/parts/parse` + `GET /api/parts`

**Time:** 1 day · **Complexity:** 3/5

**Steps**

1. `app/api/parts/parse/route.ts` — `runtime`/`dynamic`, `withRequestContext`, the POST flow above
   (`getServerSession` → JSON body parse + `parseRequestSchema` → `parseService.parse` →
   `{ detected, warnings }` `200`).
2. `app/api/parts/route.ts` — the GET flow (`partsListQuerySchema` → `listDetected`/`listConfirmed` by
   which param is present).
3. `route.test.ts` for both (mock `getServerSession` + `parseService`).

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm test`. Handler tests: `401` unauth; `400` malformed
body / bad query (both/neither param); the `PartError` status matrix (`404`/`409`/`413`/`422`/`500`) via
`partErrorResponse`; `cause` **never** in the body; `200` success shapes.

**Commit** — `feat(parts): add POST /api/parts/parse + GET /api/parts routes`

---

## Commit 3 — Dashboard Server Actions

**Time:** 1 day · **Complexity:** 3/5

**Steps**

1. `app/(dashboard)/dashboard/projects/[projectId]/parts-actions.ts` — `parseAction`,
   `confirmPartAction`, `updateConfirmedPartAction`, `deleteConfirmedPartAction`: `requireUser` (outside
   try/catch) → validate → `parseService` → `partErrorPresentation[code].key` → `revalidatePath` →
   generic-on-throw. Structured `logger` events (the projects precedent).
2. `parts-actions.test.ts` — validation → key; service error → key; success → `{ ok: true }` /
   `revalidatePath` called; unexpected throw → `errors.generic`.

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `format:check`. Actions never
import Prisma / build HTTP; `userId` always the session's; no `cause`/internal detail in a returned
key.

**Commit** — `feat(parts): add parse/confirm/edit/delete dashboard Server Actions`

---

## Edge Cases

- **Unauthenticated** — route → JSON `401` (`unauthorized()`); action → `requireUser` redirect to
  `/login?next=…`.
- **Non-JSON or malformed body** (POST parse) → `badRequest()` (`400`), service never called. Covers
  both a malformed JSON payload **and** a wrong `Content-Type` (e.g. `text/plain`) — `request.json()`
  throws in either case, caught the same way. This is a **distinct branch** from a well-formed JSON body
  that fails the schema (also `400`, but via `safeParse`).
- **`GET /api/parts` with both or neither param** → `400` (the exclusive-or refine).
- **Foreign/missing `fileId`/`projectId`/`detectedPartId`** → the service returns `NOT_FOUND` → `404`
  (route) / `errors.notFound` (action); never reveals existence.
- **Concurrent parse** → service `ALREADY_PARSING` → `409` / `errors.alreadyParsing`.
- **Unreadable / too-complex DXF** → `PARSE_FAILED` `422` / `TOO_COMPLEX` `413`.
- **Invalid confirm/edit fields** → `INVALID_FIELDS` `400` (route) / `errors.invalidFields` (action);
  the field schema is the single gate.
- **Empty parse** (0 detected + warnings) → `200` `{ detected: [], warnings }` — a success.
- **Unexpected throw** in an action → caught, logged, `errors.generic` (never a stack/`cause` to the
  client).

---

## Test Requirements

Per the R-doc convention (Unit / Integration / E2E).

### Unit

- **Validators** (`part-validators.test.ts`, extended): `parseRequestSchema` accepts a cuid, rejects a
  non-cuid; `partsListQuerySchema` accepts `{fileId}` alone and `{projectId}` alone, rejects both and
  neither; the param schemas require cuids.
- **Routes** (`route.test.ts`, mock `getServerSession` + `parseService`): `401` unauth; **`400` from a
  `request.json()` throw** (non-JSON / wrong content-type — asserted as its **own branch**, distinct
  from) **`400` from a well-formed body failing `safeParse`**; `400` bad query (both/neither param);
  success `200` bodies (`{ detected, warnings }`, `{ detected }`, `{ confirmed }`); every `PartError`
  code → its mapped status; the response body is `{ error: <code> }` and **never** contains `cause`.
- **Actions** (`parts-actions.test.ts`, mock `requireUser` + `parseService` + `revalidatePath`):
  a Zod failure → a **`validation.*`** key (service **not** called); a service `PartError` →
  its **`errors.*`** `partErrorPresentation` key (the two families kept distinct); success →
  `{ ok: true, … }` + `revalidatePath` called; an unexpected throw → `errors.generic`; `parseService`
  always called with `session.user.id`.

### Integration

- _None_ — the transport is exercised at the handler/action layer with a mocked service; the real
  service→repo→DB path is R7 (and the repos' real-DB tests deferred there).

### E2E

- **Auth-wiring leg only** (the FT-020/030 precedent): an **unauthenticated** `POST /api/parts/parse`
  gets a `401` (and the R6 review UI redirects to `/login`). The authenticated lifecycle is proven at
  the handler/service layers, not re-driven through a browser.

---

## Definition of Done for R5

- [ ] `parseRequestSchema` + `partsListQuerySchema` (exclusive-or) + id-param schemas in
      `modules/parts/validators`; reuse `confirmPartFieldsSchema`. _(C1)_
- [ ] `app/api/parts/http.ts` — `partErrorResponse` (status from `partErrorPresentation`, `cause`
      logged 5xx-only, never sent) + `unauthorized`/`badRequest`. _(C1)_
- [ ] `POST /api/parts/parse` (`{fileId}` → `{detected, warnings}` `200`) + `GET /api/parts`
      (`fileId`→detected / `projectId`→confirmed); `runtime="nodejs"`, `withRequestContext`; auth →
      validate → service → map. _(C2)_
- [ ] `parseAction` + `confirmPartAction` + `updateConfirmedPartAction` + `deleteConfirmedPartAction`
      (thin adapters over the same service; `requireUser`; `revalidatePath`; keys not messages). _(C3)_
- [ ] No business logic in transport; `userId` always from the session; no `cause`/internal detail in
      any response/returned key; REST canonical + actions as adapters (no HTTP self-call). _(C2/C3)_
- [ ] Handler + action + validator unit tests green; the unauthenticated-`POST` `401` e2e leg. _(C2/C3)_
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`, `format:check` pass.

**Status: R5 COMPLETE (2026-07-06) — all 3 commits implemented; uncommitted (user commits). 511 tests
green at R5 close.** As-built deviations from this plan: (1) `parseAction` takes `{ projectId, fileId }`
via a dedicated `parseActionSchema` (`projectId` for `revalidatePath` only); (2) the actions import the
read-model view types (`DetectedPartView`/`ConfirmedPartView`) **from the service** (`parse.service.ts`
re-exports them), not from a repository — the boundary lint (ADR-012) forbids a route/action importing a
repository, even type-only; (3) the `parts` namespace i18n message entries remain deferred to R6 (keys
stable now). Everything else shipped as specified.

> **Next:** R6 — the review UI on `[projectId]`: a Parse/Re-parse action, the detected-parts grid
> (`polygonToSvgPath` preview + bbox + source badge) with Confirm, the editable confirmed-parts table,
> and the transient `warnings` surfaced; loading/empty/error/`FAILED` states; i18n (`en`/`fr`) + the
> deferred `parts` namespace entries; dark mode; actions passed as props (no `@/server/di` in
> components).
