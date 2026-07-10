# FT-050 · R3 — API Route + Server Action

**Parent:** [05-sheet-constraints.md](05-sheet-constraints.md) → Requirement R3
**Depends on:** R2 (`NestingParametersService` + `validateNestingParameters` +
`nestingParamsErrorPresentation` + the `nesting` module barrel), FT-040 · R5 (the transport patterns
this mirrors — thin route over the service, `http.ts` response helpers, the validation-family split,
`withRequestContext`, `runtime="nodejs"`).
**Goal:** the HTTP + dashboard surface for nesting parameters — `GET`/`PUT /api/nesting-parameters`
(the canonical REST endpoint) and `saveNestingParametersAction` (the dashboard adapter over the
**same** service). Auth → validate (Zod) → service → map `Result`. No business logic in the transport;
no HTTP self-call from the action. No UI (R4).

> **Branch:** `feat/ft-050-r3-routes-and-actions` — branched off the **feature branch**
> `feat/ft-050-sheet-constraints` (two-level flow, `CONTRIBUTING.md`), **not** off `develop`. Merged
> **locally** into the feature branch when done (no per-R PR). Each section is **one commit** —
> self-contained, leaves the repo working.
>
> **Commit messages:** C1 `feat(nesting): add GET/PUT /api/nesting-parameters route` ·
> C2 `feat(nesting): add saveNestingParametersAction dashboard action`

---

## Design

### One resource, one route file, two methods

Unlike FT-040 (a `/parts/parse` action endpoint **plus** a `/parts` list endpoint — two files),
FT-050 is a **single resource** — the one parameter set per project — so it is one route file with two
methods on the same path `/api/nesting-parameters`:

- **`GET /api/nesting-parameters?projectId=`** → the saved values **or** the saved values `DEFAULT_NESTING_PARAMETERS` when no row exists (defaults are returned, not persisted).
  (`getForProject`). Always returns a populated object; a project with no saved row is **not** a 404
  (only a foreign/missing project is).
- **`PUT /api/nesting-parameters`** (body `{ projectId, ...fields }`) → validate + upsert
  (`saveForProject`) → the saved values. **`PUT`, not `POST`** — the operation is an **idempotent
  replace** of the project's single parameter set (upsert; re-sending the same body is a no-op change).
  Returns **`200`** with the saved values (not `201`: identity is the project, which already exists;
  create-vs-update is invisible to the client, exactly the upsert semantics).

Both methods return the **same** shape — `{ parameters: NestingParametersValues }` — so the R4 form
reads one DTO whether it just loaded or just saved. (Contrast FT-040's deliberately **different**
`{ detected }` / `{ confirmed }` shapes; here there is one resource, one shape.)
`NestingParametersValues` is already JSON-safe (numbers, nullable strings, an enum — **no `Date`**,
since the service projects away `createdAt`/`updatedAt`), so there is no serialization transform.

### Transport validators — a tiny scope schema, reusing the R2 field schema

R3 adds only the **id-scope** validation; the **field** validation is R2's `nestingParametersSchema`,
reused verbatim (the FT-040 split: `confirmPartParamsSchema` for ids + `confirmPartFieldsSchema` for
values). Added to `modules/nesting/validators/nesting-parameters-validators.ts`:

```ts
const cuid = z.cuid({ message: "validation.idInvalid" })

/** GET query scope + PUT/action body scope — always exactly a projectId. */
export const nestingParametersScopeSchema = z.object({ projectId: cuid }).strip()
export type NestingParametersScope = z.infer<typeof nestingParametersScopeSchema>
```

- One schema serves the GET query, the PUT body scope, and the action scope (all are just
  `{ projectId }`). `.strip()` drops extras.
- **`z.cuid()` is correct here** — every FT-050 id is a `projectId` (Prisma `@default(cuid())` = cuid
  v1). There is **no** cuid2 file-id in this feature, so the FT-040 cuid2 validator bug does **not**
  apply (noted so no one "fixes" it to the regex form unnecessarily).
- The PUT body is validated in **two independent parses** (scope + fields), mirroring the action —
  `nestingParametersSchema.strip()` discards the `projectId` from the field parse, so the two never
  interfere.

### HTTP response helpers — one place, mirroring `parts/http.ts`

`src/app/api/nesting-parameters/http.ts`:

```ts
export const unauthorized = () => NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 })
export const badRequest = () => NextResponse.json({ error: "VALIDATION" }, { status: 400 })
export const nestingParamsErrorResponse = (error: NestingParamsError): NextResponse => {
  const { status } = nestingParamsErrorPresentation[error.code]
  if (status >= 500) logger.error(error.cause ?? new Error(`nesting params error: ${error.code}`))
  return NextResponse.json({ error: error.code }, { status })
}
```

Identical discipline to `parts/http.ts`: the status/body mapping lives in one place; `cause` is
**logged (5xx only), never sent**; a `NestingParamsError` becomes `{ error: <code> }` at the mapped
status. **401 is JSON, never a redirect** (a `fetch` client can't follow one).

### Validation-family split (Option B — the FT-040 R5 policy)

Two error families, never mixed:

- A **Zod** failure (bad `projectId`, malformed fields) → in the **route** a `400` (`badRequest`); in
  the **action** the failing issue's message (a `validation.*` key, field-level for the R4 form).
- A service **`NestingParamsError`** → in the route the mapped HTTP status
  (`nestingParamsErrorResponse`); in the action `nestingParamsErrorPresentation[code].key` (an
  `errors.*` key).

The REST route is the canonical HTTP surface; the action is the dashboard adapter over the **same**
`nestingParametersService` — no duplicated logic, no HTTP self-call.

### The GET is served by the route **and** (in R4) directly by the RSC

The R4 settings form is a Server Component that will call `nestingParametersService.getForProject`
**directly** (the parts page precedent — `page.tsx` calls `parseService.listDetected`), so the `GET`
route exists for API parity / external clients, not as the form's data path. The **mutation** goes
through the Server Action (`saveNestingParametersAction`); the form never calls the `PUT` route
itself. Both the route and the action call the one service.

---

## Commit 1 — `nestingParametersScopeSchema` + `http.ts` + `GET`/`PUT /api/nesting-parameters`

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `modules/nesting/validators/nesting-parameters-validators.ts` — add `nestingParametersScopeSchema`
   (+ `NestingParametersScope` type) and the local `cuid`. Re-export via `validators/index.ts`.
2. `src/app/api/nesting-parameters/http.ts` — `unauthorized` / `badRequest` /
   `nestingParamsErrorResponse` (per Design; imports `nestingParamsErrorPresentation` +
   `NestingParamsError` from the `nesting` barrel/service, `logger` from observability).
3. `src/app/api/nesting-parameters/route.ts` — `runtime = "nodejs"`, `dynamic = "force-dynamic"`,
   both handlers wrapped in `withRequestContext`:
   - **`GET`**: `getServerSession` → `401` / parse `?projectId=` with `nestingParametersScopeSchema`
     → `400` / `nestingParametersService.getForProject(session.user.id, projectId)` →
     `nestingParamsErrorResponse` on `!ok` / `NextResponse.json({ parameters: value })`.
   - **`PUT`**: `getServerSession` → `401` / `request.json()` in a try/catch → `400` on throw
     (non-JSON / wrong `Content-Type`, a **distinct** branch from schema failure) / scope parse
     (`nestingParametersScopeSchema`) → `400` / `nestingParametersService.saveForProject(userId,
 projectId, fields.data). The service re-validates as
 defense-in-depth; a service `INVALID_FIELDS`still maps
 to`400`, but a valid transport request should never
 hit that branch. → `nestingParamsErrorResponse`on`!ok`/`NextResponse.json({ parameters: value },
     { status: 200 })`.
4. `route.test.ts` — mock `getServerSession` + `nestingParametersService` + `logger`. Assert: `401`
   unauth (both methods); GET `400` bad/missing `projectId`; GET `200 { parameters }` (defaults +
   saved); PUT `400` non-JSON branch **separately** from PUT `400` schema branch; PUT `200
{ parameters }`; the error status matrix (`NOT_FOUND 404`, `INVALID_FIELDS 400`, `INTERNAL 500`);
   `cause` never in the body.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test` pass. No business logic in the route (grep:
  no ownership/validation beyond the scope Zod; the service owns it). `401` is JSON, not a redirect.

**Commit**

```
feat(nesting): add GET/PUT /api/nesting-parameters route
```

---

## Commit 2 — `saveNestingParametersAction`

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/app/(dashboard)/dashboard/projects/[projectId]/nesting-parameters-actions.ts` (`"use server"`)
   — mirrors `parts-actions.ts`:
   - `saveNestingParametersAction(
  input: NestingParametersScope & NestingParametersFields,
)` →
     `SaveNestingParametersResult`.
   - `requireUser()` **outside** the try/catch (may redirect to `/login` when unauthenticated).
   - Validate **scope** (`nestingParametersScopeSchema`) then **fields** (`nestingParametersSchema`)
     — each Zod failure → `{ ok: false, error: issue.message ?? GENERIC }` (a `validation.*` key).
   - `nestingParametersService.saveForProject(session.user.id, scope.projectId, fields.data)` →
     `!ok` → `{ ok: false, error: nestingParamsErrorPresentation[code].key }`.
   - Success → `revalidatePath(PROJECT_ROUTES.detail(scope.projectId))` → `{ ok: true, parameters }`.
   - Unexpected throw → `logger.error` → `{ ok: false, error: GENERIC }` (`errors.generic`).
   - `SaveNestingParametersResult = { ok: true; parameters: NestingParametersValues } | { ok: false;
error: string }`.
2. No **read** action — the R4 RSC calls `nestingParametersService.getForProject` directly (the parts
   page precedent). R3 ships only the mutation adapter.
3. `nesting-parameters-actions.test.ts` — mock `requireUser` + `nestingParametersService` + `logger` +
   `next/cache`. Assert: invalid scope/fields → `validation.*` key (no service call); service error →
   `errors.*` key; success → `revalidatePath` called + `{ ok: true, parameters }`; a thrown service
   error → `errors.generic`.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`, `format:check` pass. The action holds no
  business logic; it never sees a client user id (always the session user); it calls the service, not
  the route.

**Commit**

```
feat(nesting): add saveNestingParametersAction dashboard action
```

---

## Edge Cases

- **Unauthenticated** → route: JSON `401` (both methods); action: `requireUser` redirects to
  `/login`.
- **Missing/foreign `projectId`** → `NOT_FOUND` (404) from the service (non-enumerating).
- **Bad `projectId` shape** → route `400` (`badRequest`); action `validation.idInvalid` key.
- **Non-JSON PUT body / wrong `Content-Type`** → route `400` via the `request.json()` try/catch — a
  **distinct** branch from a well-formed body that fails the schema.
- **Invalid fields** → scope/field Zod failures never reach the service. Route → `400`; action →
  the first `validation.*` key from the failing schema issue (field-level in R4). A service
  `INVALID_FIELDS` is defense-in-depth and maps through `nestingParamsErrorPresentation`.
- **No saved row on GET** → `200` with `DEFAULT_NESTING_PARAMETERS` (never `404`).
- **`DbError`** → `INTERNAL` (route `500`, `cause` logged not sent; action `errors.generic`).
- **Extra body fields** → `.strip()`ped (scope + field schemas) before the service.

---

## Test Requirements

Per the R-doc convention (Unit/Integration/E2E; heavy suites finalize in R5).

### Unit

- `nestingParametersScopeSchema` — valid `projectId` passes; missing/bad → fail; extras stripped.

### Integration (handler-level, mocked service)

- `route.test.ts` — the full status/shape matrix above (401 / GET 400+200 / PUT non-JSON-400 vs
  schema-400 / PUT 200 / error matrix / `cause` never leaks).
- `nesting-parameters-actions.test.ts` — validation-family split, `revalidatePath` on success,
  service-error + throw mapping.

### E2E

- `tests/e2e/nesting-parameters-auth.spec.ts` (R5) — unauthenticated `GET`/`PUT` → **JSON 401, never
  a redirect** (mirrors `parts-auth` / `uploads-auth`). Flagged here, delivered in R5 with the wrap-up.

---

## Definition of Done for R3

- [ ] `nestingParametersScopeSchema` (+ type) added + re-exported. _(C1)_
- [ ] `app/api/nesting-parameters/http.ts` (`unauthorized` / `badRequest` /
      `nestingParamsErrorResponse`, `cause` 5xx-logged-never-sent). _(C1)_
- [ ] `GET`/`PUT /api/nesting-parameters` (`runtime="nodejs"`, `force-dynamic`, `withRequestContext`;
      GET returns `{ parameters }` for both saved rows and
      missing rows (via `DEFAULT_NESTING_PARAMETERS`; never
      404 for an absent parameters row).; PUT non-JSON 400 branch; both `{ parameters }`; 200). _(C1)_
- [ ] `route.test.ts` — status/shape matrix; `cause` never in body. _(C1)_
- [ ] `saveNestingParametersAction` (validation-family split, `revalidatePath`, no read action). _(C2)_
- [ ] `nesting-parameters-actions.test.ts`. _(C2)_
- [ ] No business logic in route/action (service owns it); REST canonical, action thin, no HTTP
      self-call; ADR-012 boundaries lint clean. _(all)_
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`, `format:check` pass.

**Status: R3 COMPLETE (2026-07-10).** C1 `nestingParametersScopeSchema` + `http.ts` + `GET`/`PUT
/api/nesting-parameters` (+ route.test + scope-schema units) · C2 `saveNestingParametersAction`
(validation-family split, `revalidatePath`, no read action) (+ test). Full suite 571 tests green;
typecheck / lint / build / format pass. User owns git — commits per the messages above; branch
`feat/ft-050-r3-routes-and-actions` merges locally into `feat/ft-050-sheet-constraints`.

> **Next:** R4 — the Sheet & Constraints form on the project detail page (RHF +
> `zodResolver(nestingParametersSchema)`, defaults prefill via the RSC `getForProject`, grouped
> sheet/constraints, rotation select, `saveNestingParametersAction`), + the `nesting` i18n messages.
