# FT-020 · R3 — Zod validators (payload + list-query)

**Parent:** [02-projects.md](02-projects.md) → Requirement R3
**Depends on:** R2 (the `ProjectService` boundary this validates input for), FT-010 auth
validators (the shared-schema + i18n-key convention to mirror).
**Goal:** the **single source of truth** for _is this input well-formed?_ — the create /
rename payload schemas, the route-param schema, and the list-query schema — consumed
unchanged by the R4 API routes/Server Actions and the R5/R6 forms. Payload validation
only; **no authorization, no domain rules** (those live in the service, R2).

> **Branch:** `feat/ft-020-r3-validators` (off `develop`).
> Two commits — each self-contained, leaves the repo working. C1 is a small R2-boundary
> refactor the validator depends on; C2 is the validators.

> **Plan refinement vs the parent doc.** Parent R3 lists a `sort`
> (`createdAt`/`updatedAt`/`name`) field in the list-query schema. **`sort` is dropped**
> — R2 dropped it from `findMany` (a single-value union is dead code; alternate sort keys
> each need their own index and arrive with the feature that measures the need — R2
> Deviations, R1 § Design). The R3 schema matches the real `ListQuery` contract exactly.
> Parent doc R3 + Build Order to be synced (flagged, not silently changed).

---

## Design

- **Placement:** `src/modules/projects/validators/` — `project-validators.ts` +
  `index.ts` barrel. Grouped under a single `projectValidators` const (mirrors
  `authValidators`) so the surface scales as later payloads land, with `z.infer` types
  exported for the route/form consumers.
- **Payload validation only.** These schemas answer _well-formed?_ — never _allowed?_ or
  _legal transition?_. Ownership and the status machine stay in `ProjectService` (R2).
  A validator never touches Prisma, `next/headers`, or the session.
- **Single source of truth.** Each schema is defined once and consumed by **both** the
  client form (via `@hookform/resolvers/zod`) and the server (route/action) — the form
  and the server can never diverge on what is well-formed. Same rule as `authValidators`.
- **Dependency direction — validator, service, repository all depend _down_ on the
  domain.** The shared query contract (`ProjectFilter`, `ListQuery`) moves into
  `domain/project.types.ts` (C1). The validator's inferred output is asserted to
  `satisfies ListQuery` against **that domain type — not `ProjectService.ListQuery`**.
  Coupling the validator to the service would invert the layering (validator → service);
  everything pointing at the pure domain type keeps the arrows one-way:
  `validator → domain ← service ← repository`.
- **i18n message keys, not sentences.** Every `message` is an i18n **key** relative to a
  new `projects` namespace (`validation.*`), resolved by the form through
  `useTranslations("projects")`. C2 adds the keys to `messages/en.json` +
  `messages/fr.json` so no emitted key is orphaned (CLAUDE.md i18n rule).
- **The list-query schema is the single parse boundary for URL search params.** The R4
  `GET /api/projects` handler receives every query value as a **string**. The schema
  therefore **coerces** `limit` (`z.coerce.number()`) and defaults `filter`/`limit`, so
  the route hands the service a fully-typed `ListQuery` with no ad-hoc parsing.
- **Bound, never clamp.** An out-of-range `limit` or an invalid `filter` is a **validation
  error**, not silently clamped to the max / coerced to a default (parent doc rule + Edge
  Cases). A missing `limit`/`filter` uses the default; a _present but invalid_ one rejects.
- **Limits are named constants**, not scattered literals — `DEFAULT_LIST_LIMIT = 20`,
  `MAX_LIST_LIMIT = 100`, exported so the repository, tests, API docs, and the R5
  pagination UI share one definition.
- **`cursor` stays opaque — decoding is intentionally outside validator scope.** The
  schema validates only that `cursor` is a non-empty string when present; its
  `(createdAt, id)` encoding is **internal to the repository** (R2) and R3 does **not**
  decode or re-implement it. A **malformed** cursor (anyone can edit `?cursor=…` in the
  URL) is **bad client input, not a server fault** — so C1 maps it to `INVALID_CURSOR`
  (→ HTTP 400 in R4), never `INTERNAL`/500. See C1.
- **Explicit `.strip()`** on every object schema. Stripping unknown keys is Zod's default,
  but stating it makes the policy visible: a client-supplied `userId`/`status`/`id` in a
  body is dropped, never forwarded — the service only ever sees the typed shape.

### Schemas (C2)

```ts
export const DEFAULT_LIST_LIMIT = 20
export const MAX_LIST_LIMIT = 100

// name — shared by create + rename. Trim, then 1–120 chars (parent doc; wider than auth's 100).
const name = z.string().trim().min(1, "validation.nameRequired").max(120, "validation.nameMax")

create: z.object({ name }).strip()
rename: z.object({ name }).strip() // same rule; distinct schema so the two can diverge later
idParam: z.object({ id: z.cuid() }).strip() // /projects/[id] route param — cuid (R1 schema default)

listQuery: z.object({
  filter: z.enum(["active", "archived", "all"]).default("active"), // default list = active
  cursor: z.string().min(1).optional(), // opaque; encoding internal
  limit: z.coerce.number().int().min(1).max(MAX_LIST_LIMIT).default(DEFAULT_LIST_LIMIT),
}).strip()
```

- `filter` default **`active`** — the default list excludes archived + deleted (parent §
  List filter; `all` = active + archived, still excludes deleted, enforced by the repo scope).
- `limit` **default 20, max 100** — a page big enough for the DataTable, capped so the
  query is never unbounded. Non-integer / `<1` / `>100` / non-numeric → reject.
- `idParam` uses `z.cuid()` — every `Project.id` (and user id) is `@default(cuid())` (R1).
  Keeps _every external input passes through Zod_ 100% true, including the route param.
- `create`/`rename` kept as **separate object schemas** even though identical today, so a
  future rename-only or create-only field is a local change, not a shared-schema refactor.

---

## Commit 1 — domain query contract + malformed-cursor mapping (R2-boundary fixes)

**Time:** half-day · **Complexity:** 2/5 · Touches R2 files — the validator (C2) depends on this.

Two adjustments the R3 review surfaced, both correctness/layering fixes to R2 code:

**Steps**

1. **`src/modules/projects/domain/project.types.ts`** (new) — move `ProjectFilter` (from
   the repository) and `ListQuery` (from the service) here, the pure shared contract.
   Update `project.repository.ts` and `project.service.ts` to import them from the domain
   (arrows now point down to the domain, never validator → service).
2. **Malformed cursor → `INVALID_CURSOR`, not `INTERNAL`.** A tampered/garbage
   `?cursor=…` is client input:
   - Add `INVALID_CURSOR` to `ProjectErrorCode` (`project.service.ts`).
   - In `project.repository.ts`, stop letting a `decodeCursor` failure fall through to
     `UNKNOWN`: surface a cursor-decode failure as a **distinct** signal (e.g.
     `decodeCursor` returns a `Result` and `findMany` maps a decode failure to a dedicated
     error rather than the generic catch). The `(createdAt, id)` encoding stays internal.
   - `ProjectService.list` maps that signal → `INVALID_CURSOR`. (R4 maps → HTTP 400.)
3. Update `project.service.test.ts` — add a case: a malformed-cursor signal from the repo
   surfaces as `INVALID_CURSOR` (not `INTERNAL`). Existing tests updated for the moved
   import paths only (no behavior change).

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test`.

**Commit**

```
refactor(projects): move query contract to domain and map bad cursor to INVALID_CURSOR
```

---

## Commit 2 — `projectValidators` + i18n keys + unit tests

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/modules/projects/validators/project-validators.ts` — `DEFAULT_LIST_LIMIT` /
   `MAX_LIST_LIMIT`, the `name` field schema, the `create` / `rename` / `idParam` /
   `listQuery` object schemas (all `.strip()`), grouped into
   `export const projectValidators = { create, rename, idParam, listQuery } as const`.
   Export `z.infer` types: `CreateProjectInput`, `RenameProjectInput`, `ProjectIdParam`,
   `ProjectListQueryInput`. A `satisfies ListQuery` compile guard on a parsed `listQuery`
   result (imports `ListQuery` from `domain/project.types.ts`).
2. `src/modules/projects/validators/index.ts` — barrel re-exporting `projectValidators`,
   the two limit constants, and the four input types (mirrors
   `modules/auth/validators/index.ts`).
3. `messages/en.json` + `messages/fr.json` — add a `projects.validation` block:
   `nameRequired`, `nameMax` (parallel to `auth.validation.*`). Keep both catalogs in sync.
4. Unit test `project-validators.test.ts` — accept/reject matrix (below). Vitest is
   already configured (R2 ships unit tests inline), so tests land **with** this commit.

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test`.

**Commit**

```
feat(projects): add project payload and list-query validators
```

---

## Edge Cases

- **Empty / whitespace-only `name`** → `trim()` then `min(1)` rejects (`nameRequired`).
- **`name` > 120 after trim** → rejects (`nameMax`). Leading/trailing space is trimmed, not
  counted.
- **`limit` absent** → defaults to 20. **`limit` present but `0` / negative / non-integer /
  > 100 / non-numeric string** → validation error (never clamped, never an unbounded query).
- **`filter` absent** → defaults to `active`. **`filter` present but not one of the enum**
  → validation error.
- **`id` route param not a cuid** → `idParam` rejects (R4 → 404/400, no DB round-trip).
- **`cursor` absent** → first page (`undefined`). **`cursor` present but empty string** →
  rejects (`min(1)`). **`cursor` present but malformed/tampered** → _accepted by the
  validator_ (opaque by design); the repository detects the decode failure and the service
  maps it to `INVALID_CURSOR` → **HTTP 400** (C1). Cursor decoding is intentionally outside
  validator scope; a bad cursor is bad client input, never a 500.
- **Extra/unknown fields** in a payload → `.strip()` drops them (not an error).
- **Client-supplied `userId`/`status`/`id` in a create/rename body** → not part of any
  schema → stripped; `userId` always comes from the session (R2/R4), never the payload.

---

## Test Requirements

### Unit (Vitest) — ship with the relevant commit

- **C1** — `ProjectService.list` maps a repo malformed-cursor signal to `INVALID_CURSOR`
  (not `INTERNAL`); domain-type move is import-only (existing R2 tests stay green).
- **C2** `projectValidators.create` / `.rename` — accept a valid trimmed name; reject
  empty, whitespace-only, > 120 chars; confirm the value is trimmed on success.
- **C2** `projectValidators.idParam` — accept a cuid; reject a non-cuid / empty string.
- **C2** `projectValidators.listQuery` — defaults applied (`filter: "active"`,
  `limit: 20`) on empty input; `limit` coerced from a string (`"30"` → `30`); reject
  `limit` `0` / `101` / `"abc"` / `1.5`; reject an unknown `filter`; accept an omitted and
  a non-empty `cursor`, reject an empty-string `cursor`.
- **C2** Output-type assignability: a parsed `listQuery` result `satisfies ListQuery`
  (compile-time guard against the **domain** type, like R2's `STATUS_PRESENCE`).

### Integration (Vitest)

- _None specific to R3_ — the schemas are exercised through the R4 API-route integration
  tests (malformed body → 400; `limit` over max → 400; **malformed cursor → 400**, not
  500; the create/list happy paths).

### E2E

- _None at R3_ (no user-facing surface) — the create-dialog validation error path is
  covered by the R5–R7 E2E flow.

---

## Definition of Done for R3

- [x] `domain/project.types.ts` owns `ProjectFilter` + `ListQuery`; repository + service
      import them from the domain (no validator → service dependency). _(C1)_
- [x] Malformed cursor maps to `INVALID_CURSOR` end-to-end (repo distinct signal → service
      → R4 400), never `INTERNAL`; `ProjectErrorCode` includes `INVALID_CURSOR`. _(C1)_
- [x] `project-validators.ts` — `create` / `rename` (`name` trim + 1–120), `idParam`
      (cuid), `listQuery` (`filter` default `active`, `cursor` opaque optional, `limit`
      coerced 1–100 default 20); all `.strip()`; `DEFAULT_LIST_LIMIT`/`MAX_LIST_LIMIT`
      exported; grouped `projectValidators`; `z.infer` types exported. _(C2)_
- [x] `validators/index.ts` barrel re-exports the const, the limit constants, and the four
      input types. _(C2)_
- [x] Parsed `listQuery` `satisfies` the domain `ListQuery` (no adapter in R4). _(C2)_
- [x] `messages/en.json` + `messages/fr.json` carry `projects.validation.*`; no orphaned key.
- [x] Validators hold **no** authorization / domain logic; no Prisma, `next/headers`, or
      session import (payload validation only).
- [x] Unit tests green (C1 cursor mapping; C2 create/rename/idParam/listQuery).
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Status: R3 COMPLETE (2026-07-04) — C1 + C2 shipped; 185 tests green (+16 over R2's 169).
Pending user commits.**

### Deviations from the plan (accepted)

- **`CursorError` is a distinct type widening only `findMany`'s error union**, not a new
  `DbError` code — the db layer stays purely infra; the repo owns detection (it owns the
  encoding), the service owns the `INVALID_CURSOR` mapping.
- **`limitMax` message hardcodes `100`** (not a `{max}` interpolation) — the message is
  only reachable via raw API / a hand-edited query, never the R5 page-size control, so it
  needs no runtime var from the form.
- **Extra i18n keys beyond `nameRequired`/`nameMax`** — added `idInvalid`, `limitInvalid`,
  `limitMax` to cover every rejecting rule (the plan named only the two name keys).

> **Next:** R4 — API routes (`GET`/`POST /api/projects`, `GET`/`PATCH`/`DELETE
/api/projects/[id]`) + Server Actions, each `requireUser` → validate (these schemas,
> incl. `idParam`) → call `projectService` → map `ProjectError` to HTTP
> (`INVALID_CURSOR` → 400, `NOT_FOUND` → 404, …) → return; no business logic in transport.
