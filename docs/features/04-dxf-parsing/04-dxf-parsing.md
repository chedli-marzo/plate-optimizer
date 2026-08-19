# FT-040 — DXF Parsing & Part Detection

**Status:** COMPLETE — R1–R7 done (schema/migration, parser+storage read, detection, service+repos+DI,
routes+actions, review UI, tests+wrap-up). One item consciously deferred: real-Postgres integration
tests (need a PG test harness — see R7). Uncommitted (user commits).
**Depends on:** FT-030 (stored `UploadedFile` in `UPLOADED`; `StorageService`; the parse-enqueue
seam), FT-020 (a project owns its data; `ProjectService` ownership + status machine)
**Core modules:** `modules/parts`, `modules/uploads` (status seam + storage read), `server/storage`,
`server/db`, `app/(dashboard)/dashboard/projects/[projectId]`
**Last Updated:** 2026-07-06

> Turns a stored DXF into **editable manufacturing parts**. Reads the bytes FT-030 stored, parses
> the geometry, **detects one part per closed entity** (read-only machine output = `DetectedPart`),
> lets the user **review, approve, and edit** them into `ConfirmedPart`s (quantity, thickness,
> material, rotation), and leaves those confirmed parts as the **single source of truth for nesting**
> (FT-050). Re-parsing regenerates detected parts only; user edits always win.
> See `docs/features/main.md` FT-040 and `docs/architecture-design.md` §2 (part entities), §3
> (`ParseService`), §10 (risk R4 hostile-input, extended to parsing), §12 (review UI flow).

---

## Pipeline & Invariants

```text
DXF bytes ─▶ Raw Geometry ─▶ DetectedPart[] ─▶ (user review) ─▶ ConfirmedPart[] ─▶ Nesting (FT-050)
            (parser)         (read-only)                        (user-owned)
```

The stub's invariants, made load-bearing:

- **`DetectedPart` is read-only machine output.** Produced only by the parser; never user-edited.
- **`ConfirmedPart` is user-owned.** Approved from a detected part, then optionally edited
  (quantity / thickness / material / rotation). A **full geometry snapshot** at confirm time — not a
  live reference — so it is independent of any later re-parse.
- **Parsing never modifies confirmed parts.** A parse/re-parse touches `DetectedPart` rows only.
- **User edits always take precedence.** Nothing the parser does can overwrite a `ConfirmedPart`.
- **Re-parsing regenerates detected parts only** — it deletes-and-recreates the file's
  `DetectedPart` set; confirmed parts are untouched.
- **Nesting consumes confirmed parts exclusively** (FT-050 reads `ConfirmedPart`, never
  `DetectedPart`).
- **One closed entity = one detected part (FT-040 invariant).** Every `DetectedPart` originates
  from **exactly one closed DXF entity**. No stitching of open segments into loops (deferred).
- **Supported entity set = `LWPOLYLINE` / `POLYLINE` / `CIRCLE` only.** Everything else
  (`SPLINE`/`ARC`/`ELLIPSE`/`LINE`/`TEXT`/…) becomes an `UNSUPPORTED_ENTITY` warning, never a part —
  so a drawing entirely outside this set parses to `PARSED` with `0` parts + warnings (a **success**,
  not a failure). _(Deferred feature, out of FT-040: **"approximate unsupported curves
  (SPLINE/ARC/ELLIPSE) into closed polygons prior to detection."** A substantial parser feature —
  tessellation tolerance, adaptive subdivision, closedness preservation, numerical precision,
  deterministic output — not an incremental add; keeping it separate preserves the clean MVP. Most
  real CAD exports lean on splines, so this is the biggest real-world coverage gap; `north-arrow-2.dxf`
  in `modules/parts/__fixtures__` is the fixture that pins the current behavior.)_
- **The parser never infers manufacturing metadata.** Detection produces geometry only. Quantity,
  thickness, material, and rotation are **confirmation concerns** — a `DetectedPart` has none of
  them; a `ConfirmedPart` gets them from the user (defaults: quantity `1`, rotation `0`, thickness/
  material user-supplied). No material/thickness inference from layer names, colors, etc.
- **Confirming copies geometry from the stored `DetectedPart`** — never by re-parsing the file.
  Confirm is a pure DB copy + validated scalar fields; it triggers no parser work.
- **Entity handles are provenance only.** A DXF handle is unique **within one drawing**, not
  globally; `sourceEntityHandle`/`originDetectedHandle` are for ordering/diff/UI, never treated as a
  cross-file or cross-parse stable key.

---

## Security Model & Policies

Extends FT-030's hostile-input posture (architecture §10, risk R4) from _storing_ untrusted bytes to
_parsing_ them — a larger attack surface.

- **Never execute or `eval` uploaded bytes.** DXF is parsed as data by a pure parser; no code path
  interprets file content as instructions. (Same rule FT-030 stated; now actually exercised.)
- **Bound the work — a DXF can be a DoS vector.** Cap parse cost: reject over an **entity-count
  cap** and a **per-entity vertex cap** (configurable, typed env — not magic values), fail fast with
  a `PARSE_FAILED`/`TOO_COMPLEX` reason. File size is already bounded by FT-030's upload cap. This
  keeps the **synchronous** parse inside the serverless time budget.
- **Ownership is transitive through the project** (identical to FT-030). Every parse / confirm /
  edit / delete / list first resolves the parent project through `ProjectService` (owner-scoped →
  `NOT_FOUND` on foreign/missing). Part rows have no owner column; repos are project/file-scoped.
- **Never trust client-supplied geometry or identity.** `userId` from the session; the target
  `fileId`/`projectId` validated + ownership-checked. On **confirm**, geometry is copied
  **server-side** from the `DetectedPart` the user names — the client sends only _which_ part +
  editable scalar fields (qty/thickness/material/rotation, validated), never the polygon.
- **Parse reads storage server-side by key** (private bucket, server-mediated). Adds the read
  method FT-030 deliberately deferred to `StorageService` (see below). No user-facing download.
- **Rate limiting deferred but flagged** — parse is a compute-heavier endpoint than CRUD; a strong
  candidate for the first shared limiter alongside `/api/uploads`.

---

## Domain Model

### `UploadedFile.status` — FT-040 owns the parse transitions

FT-030 reserved the enum (`UPLOADED, PARSING, PARSED, FAILED`) and wrote only `UPLOADED`. FT-040
owns the rest. Unlike `Project.status` (strict forward-only), `FileStatus` is a **re-entrant** parse
lifecycle so a file can be re-parsed / retried:

```text
UPLOADED ─▶ PARSING ─▶ PARSED
   ▲           │
   │           └─────▶ FAILED
   └──── re-parse / retry ────  (PARSED | FAILED ─▶ PARSING)
```

- `UPLOADED → PARSING` — a parse starts. Written via `modules/uploads` (the `setStatus` primitive
  FT-030 reserved), so `modules/parts` doesn't reach into another module's table (ADR-012 — a local
  status port, same pattern as FT-030's `ProjectAccessPort`).
- `PARSING → PARSED` on success — including **zero detected parts** (an empty-but-readable DXF is a
  success, not a failure). `PARSING → FAILED` only on a genuine parse error, with a user-safe
  `parseError` ∈ `{ UNREADABLE, TOO_COMPLEX, PARSER_ERROR }`. (Distinct from per-entity
  **warnings** `{ UNSUPPORTED_ENTITY, OPEN_LOOP, DEGENERATE }`, which never fail the parse.)
- `PARSED | FAILED → PARSING` — a **re-parse** re-enters `PARSING` (this is why the machine isn't
  forward-only; the transition rule lives in `modules/parts` / the uploads status port).

### `Project.status` — advance to `PARTS_READY` on first confirm

`FILES_UPLOADED → PARTS_READY` via `ProjectService.advanceStatus` (the only status writer, FT-020
invariant) — **only when the current status is `FILES_UPLOADED`** and the user has **≥1
`ConfirmedPart`** (same advance-once-if-in-expected-state idempotency as FT-030). Parsing/detection
alone does **not** advance the project; confirming does (that's what makes it nesting-ready).

### Geometry contract (locked — one definition for every helper)

So `polygonToSvgPath`, nesting (FT-050), and any comparison never have to guess:

```ts
type Point = { readonly x: number; readonly y: number } // mm
type Polygon = readonly Point[] // outer ring only (no holes in MVP)
type BoundingBox = {
  readonly minX: number
  readonly minY: number
  readonly maxX: number
  readonly maxY: number
} // mm
```

- **Outer ring only** — a part is a single closed outer boundary (holes/islands deferred).
- **Closed implicitly** — the ring is closed by definition; the **first vertex is NOT repeated** at
  the end.
- **Winding normalized to counter-clockwise (CCW)** — every stored polygon has consistent
  orientation, so downstream (nesting, area, SVG) needn't re-detect it.
- **No duplicate adjacent points** (collapsed during detection). Self-intersection is **not**
  guaranteed clean in the MVP (a `DEGENERATE` warning flags obvious cases; deep repair is deferred).
- **`boundingBox` is derived once during detection and stored** — **never recomputed on read.**
  It is a cached fact about the polygon, not a live computation.
- **`rotation`** (on `ConfirmedPart`) is **clockwise degrees relative to the part's original
  imported orientation, normalized to `[0, 360)`**. It does not rotate the stored polygon; it's an
  instruction consumed by nesting.

### Entities (two tables — locked decision)

- **`DetectedPart`** — parser-owned, regenerated on re-parse.
  `id`, `uploadedFileId` (FK → `UploadedFile`, `onDelete: Cascade`, indexed), `polygon` (JSON —
  normalized point ring, mm), `boundingBox` (JSON — `{ minX, minY, maxX, maxY }`, mm),
  `sourceEntityType` (`LWPOLYLINE | POLYLINE | CIRCLE`), `sourceEntityHandle` (the DXF handle, for
  provenance / UI diff), `createdAt`. **No user-editable fields.**
- **`ConfirmedPart`** — user-owned, never touched by parsing.
  `id`, `projectId` (FK → `Project`, `onDelete: Cascade`, indexed), `originDetectedHandle`
  (nullable — the source entity handle for provenance only; **not** a hard FK, since detected rows
  are wiped on re-parse), `polygon` (JSON snapshot), `boundingBox` (JSON snapshot), `quantity`
  (Prisma `Int`, ≥1, default 1), `thickness` (Prisma `Float`, mm, > 0), `material` (Prisma `String`
  / **`TEXT`** — see below), `rotation` (Prisma `Float`, degrees `[0,360)`, default 0), `createdAt`,
  `updatedAt`.

  **Numeric types are single-typed end-to-end** — Prisma `Float`/`Int` map straight to JS `number`;
  the service exposes `number`, never a `Decimal`, so no storage-vs-API type split. **`material` is
  `TEXT`** (length-validated) — not an enum: it doesn't block a future material catalog and needs no
  migration when **FT-080** introduces `Material`; that field simply becomes an FK then.

`ConfirmedPart` **snapshots** the geometry at confirm time, so it survives re-parse and enforces
"parsing never modifies confirmed parts" at the **schema** level (no shared row, no live FK to a
regenerated table). Nesting (FT-050) reads `ConfirmedPart` for a project.

### `ParseService` — owns the workflow, delegates the algorithms (locked refinement)

`ParseService` owns the **parse workflow** — storage read, persistence, the status transition, the
transaction — but **delegates every algorithm to pure components** (`DxfParser.parse` +
`detectParts`); it contains no geometry logic itself. It is also **invocation-agnostic**: _whether_
it runs synchronously (MVP) or in a future background worker is **outside** the service — the caller
(route / Server Action, R5) decides. That makes the later queue migration (architecture P-future,
`FileStatus` already reserves `PARSING`) nearly free: the same `ParseService.parse(file)` runs from a
worker instead of a request, no change to the workflow or the algorithms.

### Parse output is a pure value object — `ParsedDrawing` (locked decision)

**The parser and the detection algorithm are pure and never touch Prisma.** The pure pipeline
returns a plain in-memory value object; a **separate** persistence step (in `ParseService`) maps it
to rows. This is the load-bearing boundary that keeps parsing unit-testable, version-comparable,
re-runnable, exportable, and library-swappable without dragging in the database.

```text
Storage ─▶ DxfParser.parse (pure) ─▶ RawGeometry
        ─▶ detectParts (pure)      ─▶ ParsedDrawing { parts: DetectedPartCandidate[], warnings }
        ─▶ ParseService (impure)   ─▶ DetectedPartRepository   ← the ONLY code that writes parts
```

```ts
interface ParsedDrawing {
  readonly parts: DetectedPartCandidate[] // detection output, not DB rows
  readonly warnings: ParseWarning[] // TRANSIENT — returned in the parse response, never persisted
  readonly normalizedUnit: "mm" // post-normalization constant (carried from RawGeometry); NOT what the file declared
}

// A candidate carries geometry + provenance only — NO id, NO fileId, NO persistence concern.
// ParseService is what turns a candidate into a DetectedPart row (adds id/fileId).
interface DetectedPartCandidate {
  readonly polygon: Point[] // mm
  readonly boundingBox: BoundingBox // mm
  readonly sourceEntityType: "LWPOLYLINE" | "POLYLINE" | "CIRCLE"
  readonly sourceEntityHandle: string
}

interface ParseWarning {
  readonly code: "UNSUPPORTED_ENTITY" | "OPEN_LOOP" | "DEGENERATE" // i18n-keyed, user-safe
  readonly entityType?: string
  readonly handle?: string
}
```

`DetectedPartCandidate` (pure) is deliberately distinct from the persisted `DetectedPart` (adds
`id`/`uploadedFileId`). `ParseService` is the **only** writer — the parser/detector return data, the
service persists it. Re-running detection on the same `RawGeometry`, or diffing two parser versions,
never touches storage or the DB.

**`ParseService.parse` persists the `ParsedDrawing`, then returns the persisted representation** —
`DetectedPartView[]` (rows with `id`s the review UI confirms by, in the stored order) **plus the
transient `warnings[]`** — not the raw candidate `ParsedDrawing` (which stays the detector's internal
output). The persist and the `UploadedFile` status flip commit in **one transaction** (R4).

**Warnings are transient (not persisted).** They ride in the parse **response** for the UI to
render; the DB stores only the resulting `DetectedPart`s. Trade-off: warnings show on the parse
response, not on a later cold page load — acceptable for a parse-time diagnostic, and it keeps the
schema clean (no warning table). A parse that produces zero parts is still a **success** (`PARSED`
with `0` detected + warnings), not an error.

### DXF parser abstraction (SDK-isolation, R10 pattern)

The DXF library is reached **only** through a `DxfParser` port (`modules/parts` or `server/dxf`),
mirroring `StorageService`: bytes in → normalized raw geometry out (never library AST, never a DB
row). The concrete library dependency lives behind that one interface, so a future swap (or a WASM
parser) doesn't ripple. **Library pinned in R1** after evaluating **maintenance, TypeScript support,
entity coverage, and license** — not a blind pick.

**Pinned (FT-040 · R1 · C2, 2026-07-05): [`dxf-parser@1.1.2`](https://github.com/gdsestimating/dxf-parser)**
— pure-JS, **MIT**, ships its own TS types (`dist/index.d.ts`, no `@types` needed), one tiny runtime
dep (`loglevel`). Runtime coverage verified against a fixture: `header["$INSUNITS"]` (number; `4`=mm),
`LWPOLYLINE`/`POLYLINE` expose the **closed flag as `shape`** (DXF group-70 bit 1 — same field name
on both, resolving the "verify closed flag survives" check), `CIRCLE` gives `center`+`radius`. **R2
adapter notes:** (a) `parse(source)` takes a **string**, so `StorageService.get` must decode bytes→
UTF-8 before parsing; (b) the entity `handle` is a **string at runtime** (e.g. `"2A"`) even though
the `.d.ts` types it `number`, and a missing handle gets a numeric fallback — the adapter must
`String(handle)` for our `sourceEntityHandle` column. **Caveat:** last published 2022 — accepted
because DXF is a frozen format, we use only the stable entity/header reader, and the `DxfParser` port
makes a swap to `dxf`/WASM a one-file change.

### Units — normalize to millimetres (documented default)

Geometry is normalized to **mm**. Read the DXF `$INSUNITS` header; map known units to mm; when
absent/unitless, **assume mm** (fabrication default) and record the assumption. All stored polygons

- bounding boxes are mm. (Open decision resolved with a default — see below.)

### SVG preview — derived, not stored

The `polygon` is the source of truth; the **SVG preview is generated from it** at render time
(RSC/component), **not** persisted — avoids storing derived data that could drift. The pure helper
is **`polygonToSvgPath(polygon) → string`**, returning the SVG **path `d` attribute** (not a full
`<svg>` markup string, not a React component); the component supplies the `viewBox` from the
`boundingBox`. (Open decision resolved — see below.)

---

## Requirements

### R1 — Schema + migration + library pin (fifth migration)

- Add `DetectedPart` + `ConfirmedPart` to `prisma/schema/` (own file): fields per Domain Model;
  `onDelete: Cascade` from `UploadedFile`/`Project`; indexes for the list queries
  (`@@index([uploadedFileId])`, `@@index([projectId])`).
- **Pin the DXF parser dependency** after the eval (maintenance / TS / entity coverage / license);
  record the choice + rationale here. Introduce it **only** behind the `DxfParser` port (R2).
- Update `docs/architecture-design.md` §2 (part entities) + §3 (`ParseService`).
- Generate + run the migration against Neon (`DIRECT_URL`); a live query returns.

### R2 — DXF parser adapter (`DxfParser` port) + storage read

- `DxfParser` port: `parse(bytes) → Result<RawGeometry, ParseError>` where `RawGeometry` is the
  normalized subset FT-040 needs (closed entities + `$INSUNITS`), **not** the raw library AST.
  Library isolated to the driver (R10). Unit-normalization ($INSUNITS → mm) lives here. Pure/testable.
- **Extend `StorageService` with `get(key) → Result<StorageBody, StorageError>`** — the read method
  FT-030 deferred "in the shape FT-040 needs" (buffer for the whole-file parse). Add to the
  interface + both drivers (fs + s3).
- **Typed env, not magic values:** `MAX_DXF_ENTITIES` + `MAX_ENTITY_VERTICES` (parse caps →
  `TOO_COMPLEX`) and `DXF_CIRCLE_SEGMENTS` (circle→polygon approximation, R3). All in `src/config/
env.ts` with documented defaults, injected into the parser/detector at the DI call site (the pure
  modules never read env — same pattern as FT-030's upload limits).

### R3 — Part detection + geometry (pure — returns `ParsedDrawing`)

- `detectParts(rawGeometry, { circleSegments }) → ParsedDrawing` — **pure**, no I/O, no Prisma.
  **Closed `LWPOLYLINE`/`POLYLINE` and `CIRCLE` → one `DetectedPartCandidate` each** (the FT-040
  invariant); circle → polygon approximated to `DXF_CIRCLE_SEGMENTS` segments (injected, not read
  from env here). Normalize per the Geometry contract (CCW, no repeated first vertex, collapse
  duplicate points) and compute the **bounding box** once. Non-closed / unsupported entities become
  **`ParseWarning`s** (`UNSUPPORTED_ENTITY`/`OPEN_LOOP`/`DEGENERATE`), never stitched, never dropped.
- `polygonToSvgPath` — pure helper, polygon → SVG path `d` string, shared by the review UI.
- Deterministic: same DXF → same `ParsedDrawing`, parts in a **stable order by `sourceEntityHandle`**
  (matches the repo's `listDetected` ordering).

### R4 — `ParseService` + repositories (orchestration)

- `DetectedPartRepository` + `ConfirmedPartRepository` (project/file-scoped, `Result`, no policy).
  **`listDetected(fileId)` returns rows ordered by `sourceEntityHandle` ASC** — a deterministic
  order so the review grid never reshuffles after a re-parse (insertion order is undefined). Same
  determinism as the pure detector's stable ordering (R3).
- `ParseService` (workflow-owner, and the **only** part-writer): `parse(userId, fileId)` —
  owner-check the file's project → **acquire the parse lock** (transition to `PARSING` only from
  `UPLOADED`/`PARSED`/`FAILED`; if already `PARSING`, reject `ALREADY_PARSING` — one parse per file
  at a time) → `StorageService.get` → `DxfParser.parse` (pure) → `detectParts` (pure) → persist. The
  pure steps are I/O-free; only persistence touches storage/DB.
  - **Persist atomically so metadata is never half-written** — in **one transaction**: delete the
    file's existing `DetectedPart`s → insert the new set → set status `PARSED` + clear `parseError`.
    On a parse error: set status `FAILED` + store `parseError` (no detected-set change). Either the
    whole success (rows + `PARSED` + cleared error) commits, or nothing does.
  - Returns the `ParsedDrawing` (detected parts + transient `warnings`) for the transport to surface.
- Confirm/edit flow: `confirmPart(userId, projectId, detectedPartId, fields)` — **copy geometry
  server-side from the stored `DetectedPart`** (never re-parse) + validated scalar fields →
  `ConfirmedPart` (quantity default 1, rotation default 0); first confirm advances the project to
  `PARTS_READY`. `updateConfirmedPart` (qty/thickness/material/rotation), `deleteConfirmedPart`,
  `listDetected(fileId)`, `listConfirmed(projectId)`.
- `PartError` codes: `NOT_FOUND`, `ALREADY_PARSING` (→ 409), `PARSE_FAILED` (wraps `UNREADABLE`/
  `PARSER_ERROR`), `TOO_COMPLEX`, `INVALID_FIELDS`, `INTERNAL`. (No `NO_ENTITIES` — an empty parse is
  a success.) Single presentation map (status + i18n key), non-enumerating — the FT-020/030 pattern.
- Wire into `server/di.ts` (inject `DxfParser`, `StorageService`, repos, the uploads status port,
  `ProjectService`).

### R5 — API route + Server Actions

- REST canonical (FT-020/030 policy): `POST /api/parts/parse` (`{ fileId }`) → parse + detected
  list; `GET /api/parts?projectId=` (confirmed) / `?fileId=` (detected). Confirm/edit/delete as
  Server Actions for the dashboard (thin adapters over the same service). Auth → validate (Zod) →
  service → map `Result`. `runtime = "nodejs"`. No business logic in the transport.
- Validators (Zod): `fileId`/`projectId` cuid; confirm/edit fields (qty ≥1 int, thickness > 0,
  rotation ∈ [0,360), material allowlist/length).

### R6 — Review UI (project detail) — **DONE**

- On `[projectId]`: per file, a **Parse / Re-parse** action; a **detected-parts grid** (SVG
  preview + bbox + source-entity badge) with a **Confirm** action; a **confirmed-parts table** with
  inline edit (quantity / thickness / material / rotation) + delete; the parse **`warnings`**
  surfaced honestly (from the parse response — transient). Loading (parse pending), empty (no parts
  yet — a valid outcome), error (`FAILED` + `parseError`),
  and re-parse-warns-nothing-destroys-confirmed states. i18n (`en`/`fr`), dark mode, responsive.
  Actions passed as props (no `@/server/di` in components — ADR-012).
- **Delivered** (plan + notes: `R6-review-ui.md`, 4 commits). Adds the `parts` i18n namespace
  (`en`/`fr`) + three presentation maps (`parseErrorPresentation` / `warningPresentation` /
  `detectedEntityPresentation`), the `modules/parts/components/*` leaves, and the page wiring. Key
  boundary calls: **`parseError` is now exposed on `UploadedFileView`** (a user-safe token — it also
  crosses on `GET /api/uploads`; `storageKey` still never does); **`modules/parts` never imports
  `modules/uploads`**, so the status badge is passed into `FileReviewPanel` as a prop (the page is the
  composition root). Presentation-map keys are branded `` `parts.${string}` `` (absolute → root
  translator), distinct from the relative action-result keys.

### R7 — Tests + wrap-up — **DONE** (one commit, no separate R-doc)

- **Unit:** `DxfParser` adapter (R2 suite); detection + `polygonToSvgPath` + geometry-ops + part-order
  (R3 suites); `ParseService` (R4 suite — ownership → 404, `ALREADY_PARSING`, atomic persist +
  rollback, confirm copies stored geometry, advance-only-on-first-confirm-when-`FILES_UPLOADED`).
  **R7 added the missing service-level invariant: _regenerate-on-reparse never touches confirmed_**
  (parse only replaces this file's detected set + status; the confirmed repo is never mutated).
- **Acceptance fixtures (R7, new):** `modules/parts/parse-fixtures.test.ts` runs the real
  `__fixtures__/*.dxf` end-to-end (adapter + detection, no mocks) — `sample-parts.dxf` → 2 parts (bbox
  mm, handle order, one `UNSUPPORTED_ENTITY(LINE)`, non-empty SVG path) and `north-arrow-2.dxf` → 0
  parts + `UNSUPPORTED_ENTITY(SPLINE)` warnings + determinism (parse twice → identical).
- **Handler:** `route.test.ts` (parse + list, status matrix, `cause` never in body); `parts-actions`
  (R5 suites).
- **E2E (R7, new):** `tests/e2e/parts-auth.spec.ts` — unauthenticated `POST /api/parts/parse` +
  `GET /api/parts` → **JSON 401, never a redirect** (auth-wiring leg; the UI leg is `projects-auth`).
- **Still deferred — real-Postgres integration** (COLLATE "C" ordering, cascade, join-scope, JSON
  round-trips). There is **no Postgres test harness** (the vitest env points at a stub DB; the auth
  integration suite uses an in-memory Better Auth adapter, which Prisma has no equivalent of). These
  need a real PG instance (testcontainers or a dedicated Neon test branch + migrate/seed/teardown) —
  an infra decision, out of scope for this commit. COLLATE "C" byte-ordering was already verified
  **live** on Neon at R4 · C1; the repo `Json↔value` mapping is unit-proven with a mock `Db`.
- Per-R docs each carry a `Test Requirements` section (Unit / Integration / E2E).

---

## Acceptance Criteria

- [ ] Parsing a stored DXF produces `DetectedPart`s — **one per closed entity** (`LWPOLYLINE`/
      `POLYLINE`/`CIRCLE`), each with a polygon, bounding box, and a render-able SVG preview.
- [ ] Unsupported / non-closed entities are **reported as `ParseWarning`s**, never silently dropped
      and never stitched.
- [ ] The user can **confirm** a detected part into a `ConfirmedPart` and **edit** quantity,
      thickness, material, and rotation.
- [ ] **Re-parsing regenerates detected parts only** — existing `ConfirmedPart`s are untouched
      (geometry + edits preserved); user edits always win.
- [ ] The first confirmed part advances the project `FILES_UPLOADED → PARTS_READY`; a later confirm
      does **not** error.
- [ ] A parse failure sets the file `FAILED` with a **user-safe** `parseError`; an over-complex DXF
      is rejected (`TOO_COMPLEX`), never hangs the request.
- [ ] Ownership is enforced through the project (foreign `fileId`/`projectId` → 404, no leak); the
      client never supplies geometry on confirm.
- [ ] `prisma migrate` applies the part schema against Neon; a live query returns; arch §2/§3 updated.
- [ ] All FT-000 gates pass: typecheck, lint, format, `pnpm test`, `pnpm e2e`, build.

---

## Edge Cases

- **Empty DXF / no closed entities** → **`PARSED` with `0` detected parts** + any `warnings` (a
  readable-but-empty drawing is a **success**, not a failure); UI shows an honest empty state. Only
  genuinely unreadable bytes → `FAILED` (`UNREADABLE`).
- **Unreadable / corrupt / non-DXF bytes that passed the FT-030 sniff** → `FAILED`, `parseError` =
  `UNREADABLE`.
- **Pathologically large DXF** (entity/vertex over cap) → `FAILED` = `TOO_COMPLEX`, fast.
- **Re-parse after confirms** → detected set regenerated; confirmed parts (snapshots) unchanged; the
  UI may show a provenance hint via `originDetectedHandle` but never mutates a confirmed row.
- **Confirm the same detected part twice** → allowed (each confirm creates an independent
  `ConfirmedPart`); the user manages quantity via the editable field, not by re-confirming. (Open —
  see below.)
- **Delete the file** (FT-030) mid/after parse → cascade removes its `DetectedPart`s; `ConfirmedPart`s
  (project-owned snapshots) **survive** — a confirmed part is independent of its origin file.
- **Non-closed polyline that looks closed** (first == last vertex but flag unset) → treated as closed
  if the ring closes within tolerance (R3 detail); otherwise `unrecognized`.
- **Units missing** (`$INSUNITS` absent) → assume mm, recorded.
- **Concurrent re-parse** of the same file → the second request sees the file already `PARSING` and
  is rejected with `ALREADY_PARSING` (409). One parse per file at a time — the status transition is
  the lock, so there's no interleaved delete/insert; confirmed parts unaffected regardless.

---

## Build Order

1. R1 — `DetectedPart` + `ConfirmedPart` schema + migration + **DXF library pin** (+ arch §2/§3).
2. R2 — `DxfParser` port (library isolated) + `$INSUNITS`→mm + `StorageService.get`.
3. R3 — detection (closed-entity→part, bbox, unrecognized) + `polygonToSvg`.
4. R4 — repositories + `ParseService` (parse/regenerate, confirm/edit/delete, status advance) + DI.
5. R5 — `POST /api/parts/parse` + `GET /api/parts` + confirm/edit/delete Server Actions + validators.
6. R6 — review UI (parse/re-parse, detected grid, confirm, editable confirmed table).
7. R7 — tests (unit / handler / e2e auth-wiring) + acceptance/DoD sweep.

---

## Exit Criteria

DXF files consistently produce **editable `Part` entities**: parsing detects one part per closed
entity, the user reviews/confirms/edits them into confirmed parts that survive re-parse, ownership is
enforced through the project, the project advances to `PARTS_READY` on first confirm, and the repo
stays green — **ready for FT-050 to nest the confirmed parts.**

---

## Definition of Done

Follows `docs/definition-of-done.md`:

- [ ] TypeScript strict (no `any`); ESLint incl. layer boundaries + no raw `process.env`/`console`
- [ ] Responsive review UI; dark mode (semantic tokens); i18n `en`/`fr`, no hardcoded strings
- [ ] Error handling — meaningful, non-enumerating; user-safe `parseError`; no internal detail/`cause`
- [ ] Loading (parse pending) / empty (no parts) / error (`FAILED`) states
- [ ] Tests — unit + handler + e2e per `Test Requirements`
- [ ] Docs updated — this file, per-R plan docs, architecture-design §2/§3

### Architecture gates

- [ ] No business logic in UI or routes (services own it); `ParseService` is algorithm-only
- [ ] **Parser + detection are pure** (return `ParsedDrawing`); **only `ParseService` writes parts**
      via the repository — no Prisma import in the parser/detector
- [ ] Data access only via repositories (ADR-012); DXF library only behind the `DxfParser` port (R10)
- [ ] Storage read only via `StorageService.get` — no direct SDK call from a module
- [ ] Ownership resolved through `ProjectService`; file status written only via the uploads seam;
      project status only via `ProjectService.advanceStatus`
- [ ] `ConfirmedPart` never mutated by a parse (schema-enforced snapshot); REST canonical, actions thin

---

## Out of Scope (MVP non-goals)

Stitching open `LINE`/`ARC` segments into closed loops (a geometry project → later FT); inner
holes / islands (a part = single closed outer ring in MVP); splines/ellipses/text/hatch/blocks/nested
inserts (reported `unrecognized`); nesting itself (FT-050); background/queued parsing (seam only —
sync MVP); real-time collaborative editing; DWG/other formats; per-plan part-count quotas (→ FT-100).

## Future (intentional extension points)

The `ParseService` algorithm-only seam makes the sync→worker/queue swap free (FileStatus already
reserves `PARSING`). The `DxfParser` port makes a library/WASM swap local. Open-segment stitching,
holes, and more entity types extend R3's detection without touching persistence or transport.

---

## Open Decisions (resolved 2026-07-05)

- **Execution model** — **synchronous on-demand** (Server Action / route runs the parse); no queue
  infra. Bounded by upload size + entity/vertex caps. `ParseService` is invocation-agnostic so a
  future worker is additive. ✅
- **DXF capability** — a **pure-JS low-level parser + our own detection**, isolated behind a
  `DxfParser` port; library **pinned in R1** after evaluating maintenance / TS support / entity
  coverage / license. ✅
- **Parse output** — the parser + detection are **pure**, returning a `ParsedDrawing` value object
  (`DetectedPartCandidate[]` + `ParseWarning[]`); **only `ParseService` persists** it via the
  repository. The parser never touches Prisma — keeps it unit-testable, version-comparable,
  re-runnable, and library-swappable. ✅
- **Data model** — **two tables**: `DetectedPart` (read-only, regenerated) + `ConfirmedPart`
  (user-owned snapshot). Enforces the invariants at the schema level. ✅
- **Detection scope** — **closed entities only** (`LWPOLYLINE`/`POLYLINE`/`CIRCLE`); **every
  detected part originates from exactly one closed DXF entity**; open segments reported, not
  stitched. ✅
- **Units** — normalize to **mm**; read `$INSUNITS`, default mm when absent (recorded). ✅ _(default;
  push back if inch-first)_
- **SVG preview** — **derived at render time** via `polygonToSvgPath` (returns the SVG path `d`
  string; component supplies `viewBox` from the bbox), not stored. ✅
- **Geometry contract** — `Point{x,y}` mm; polygon = outer ring, CCW, first vertex not repeated, no
  duplicate adjacent points; bbox derived once at parse, never recomputed on read; `rotation` =
  clockwise degrees vs original, `[0,360)`. ✅
- **Numeric types** — single-typed end-to-end: `quantity` `Int`, `thickness`/`rotation` `Float` →
  JS `number` (no `Decimal`/`number` split). ✅
- **Material field** — **`TEXT`** (length-validated), not an enum — becomes an FK when FT-080 adds a
  material catalog, no migration blocked. ✅
- **Warnings** — **transient** (parse response only, not persisted); an empty parse is a success. ✅
- **Re-parse concurrency** — one parse per file; a second concurrent parse → `ALREADY_PARSING`
  (409). Persist (delete+insert detected, set `PARSED`, clear `parseError`) is one transaction. ✅
- **Confirm semantics** — a confirm creates an **independent** `ConfirmedPart`, copying geometry
  from the stored `DetectedPart` (never re-parses); quantity is an editable field (default 1), not a
  re-confirm count. ✅

---

## Related

- `docs/features/main.md` — FT-040
- `docs/features/03-file-upload/03-file-upload.md` — `UploadedFile`, `FileStatus`, storage seam,
  the deferred `StorageService.get` this feature adds
- `docs/features/02-projects/02-projects.md` — ownership, `advanceStatus`, status machine
- `docs/architecture-design.md` §2 (part entities), §3 (`ParseService`), §10 (R4 hostile input,
  R10 dependency isolation), §12 (review UI flow)
- ADR-012 (data-access layer / module boundaries), ADR-005 (Neon), ADR-013 (logging)
