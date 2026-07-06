# FT-040 · R2 — `DxfParser` Port + `StorageService.get` + Parse-Cap Env

**Parent:** [04-dxf-parsing.md](04-dxf-parsing.md) → Requirement R2
**Depends on:** R1 (the pinned `dxf-parser@1.1.2` + the part tables), FT-030 · R2 (the
`StorageService` seam + both drivers this extends)
**Goal:** the **read + parse infrastructure** the service layer (R4) will orchestrate — (1) a
`DxfParser` **port** that turns raw bytes into a normalized, library-agnostic `RawGeometry`
(the SDK isolated to one adapter, `$INSUNITS`→mm applied, DoS caps enforced), (2) the
`StorageService.get` method FT-030 deferred, on the interface + both drivers, and (3) the typed
parse-cap env. **All pure/infra — no detection, no service, no persistence, no UI** (detection is
R3, orchestration R4).

> **Branch:** `feat/ft-040-r2-dxf-parser-and-storage-read` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

> No migration, no new dependency (the parser was pinned in R1). One new env group. The
> `DxfParser` singleton is **not** wired into `server/di.ts` here — nothing consumes it until
> `ParseService` (R4); R2 ships the port, the adapter, and its factory, all unit-tested in
> isolation.

---

## Design

### Boundary map — where R2 sits

```text
                    ┌────────────────── R2 (this doc) ──────────────────┐
UploadedFile.key ─▶ StorageService.get(key) ─▶ bytes ─▶ DxfParser.parse(bytes) ─▶ RawGeometry
                    (server/storage)                    (server/dxf, SDK-isolated)   │
                    └───────────────────────────────────────────────────────────────┘
                                                                                      ▼
                                            R3: detectParts(rawGeometry, {circleSegments}) ─▶ ParsedDrawing
                                            R4: ParseService orchestrates get → parse → detect → persist
```

R2 delivers the two left boxes + the env that bounds them. Both are **pure or infra**, both are
independently unit-testable, and neither imports the other (the service in R4 composes them).

### 1. `StorageService.get` — the deferred read method (FT-030 · R2 seam)

FT-030 shipped `put`/`delete` and **deliberately deferred `get`** "in the shape FT-040 needs."
FT-040 needs the **whole file in memory** to parse it, so:

```ts
get(key: string): Promise<Result<StorageBody, StorageError>>
```

- **Returns `StorageBody` (`Uint8Array`) — the existing boundary alias**, not a stream. The upload
  path already reads the ≤25 MB file into memory (FT-030 · R3) and the DXF parser needs the full
  text anyway, so a buffer is the honest shape. The `StorageBody` alias means widening to streams
  later is still a one-line change, per FT-030's note.
- **Bytes in, bytes out — `get` does not decode.** Text decoding (UTF-8) is a **DXF-specific**
  concern and lives in the `DxfParser` adapter (below), not in generic storage. `get` is
  format-agnostic.
- **Two new `StorageErrorCode`s** — `get` has a failure mode `put`/`delete` don't: the object is
  **absent**. That's distinct from a backend error and the caller (R4) treats it differently (the
  DB row exists but the object is gone — a data-integrity fault, not a user error):
  - `NOT_FOUND` — the key resolves to no object (fs `ENOENT`; S3 `404`/`NoSuchKey`).
  - `READ_FAILED` — the backend was reached but the read failed (non-404 HTTP status).
  - (`SERVICE_UNAVAILABLE` for network/credentials, reused — same classify rule as `put`.)
- **Both drivers implement it**, keeping the two-driver parity FT-030 established:
  - **`fs`** — `readFile(rootDir/<key>)`; `ENOENT` → `NOT_FOUND`, other I/O error → `READ_FAILED`.
    Keys are trusted server-generated opaque paths (no traversal guard needed — FT-030's note).
  - **`s3`** — `GetObjectCommand`; read the body via the SDK v3 stream helper
    `res.Body.transformToByteArray()` → `Uint8Array`. Classify by category (never by SDK error
    name): `$metadata.httpStatusCode === 404` → `NOT_FOUND`; another numeric status →
    `READ_FAILED`; no response (network/creds) → `SERVICE_UNAVAILABLE`. The `classify` helper is
    generalized to take the reached-backend code (`READ_FAILED` here) instead of the hardcoded
    write/delete pair.

### 2. `DxfParser` port — the SDK-isolation seam (R10 pattern)

Mirrors `StorageService`: the `dxf-parser` dependency is reached through **one interface**, in
**one file**, so a later swap (another lib, a WASM parser) is local. Lives in **`server/dxf/`**
(infra SDK-isolation, parallel to `server/storage`); detection (R3) lives in `modules/parts`
(domain). `RawGeometry` is the contract between them.

```ts
// server/dxf/types.ts — library-agnostic. NO dxf-parser type ever crosses this boundary.
interface DxfParser {
  // Pure + synchronous: bytes → normalized geometry. No I/O (the caller did the read).
  parse(bytes: Uint8Array): Result<RawGeometry, ParseError>
}

interface RawGeometry {
  // Renamed from `sourceUnit`: the value is a CONSTANT the adapter guarantees AFTER normalization,
  // not what the file declared. Naming it `sourceUnit` would falsely imply the DXF said "mm".
  readonly normalizedUnit: "mm"
  readonly entities: RawEntity[] // supported closed-capable kinds, IN ORIGINAL DXF ORDER
  readonly unsupported: RawUnsupportedEntity[] // other kinds seen, IN ORIGINAL DXF ORDER — R3 → warnings
}

type RawEntity = RawPolyline | RawCircle
interface RawPolyline {
  readonly kind: "LWPOLYLINE" | "POLYLINE"
  readonly handle: string // String(entity.handle) — see gotcha below
  readonly closed: boolean // the DXF closed flag (dxf-parser `entity.shape`), AS REPORTED
  readonly vertices: RawPoint[] // mm, 2D (z dropped). Vertex ORDER preserved exactly as read (R3 winding depends on it)
}
interface RawCircle {
  readonly kind: "CIRCLE"
  readonly handle: string
  readonly center: RawPoint // mm
  readonly radius: number // mm
}
interface RawUnsupportedEntity {
  readonly type: string // e.g. "LINE", "SPLINE", "TEXT"
  readonly handle: string
}
type RawPoint = { readonly x: number; readonly y: number } // mm; R3 formalizes the shared `Point`

// Deliberately NO `message` (unlike StorageError/DbError). ParseError is internal to the parts
// module; the transport maps `code` → { status, i18n key } via the presentation map (FT-020/030
// pattern) — that's the single source of human-readable text. `code` doubles as the log key.
interface ParseError {
  readonly code: "UNREADABLE" | "TOO_COMPLEX" | "PARSER_ERROR"
  readonly cause?: unknown // server-log only, never sent to a client
}
```

**What the adapter does (`server/dxf/dxf-parser.ts`), and only the adapter:**

1. **Decode bytes → string.** `new TextDecoder("utf-8").decode(bytes)`, then
   `new DxfParser().parseSync(text)`. The **string-input gotcha (R1 · C2) is contained here** — the
   port takes bytes; the library's `parse(string)` never leaks out. **Encoding assumption
   (documented, not enforced in the MVP):** DXF is historically ASCII and modern exports are usually
   UTF-8 (a superset of ASCII), so `TextDecoder("utf-8")` covers the common cases. Some CAD tools
   emit **UTF-16** — those are **not** handled in the MVP; a UTF-16 file typically fails to parse and
   surfaces as `UNREADABLE` (not silently mis-decoded, since the DXF group-code structure won't
   match). A one-line comment records this so it's a known limit, not a surprise. `parseSync`
   returning `null` or throwing → `UNREADABLE` (see the code distinction below).
2. **Enforce the caps → `TOO_COMPLEX`** (injected, not read from env here — DI passes them):
   - total `dxf.entities.length > maxEntities` → `TOO_COMPLEX` (fail fast, before extraction).
     **`unsupported` entities count toward this cap** — it's on the _total_ parsed entity count
     (`dxf.entities.length`), checked before we split supported from unsupported, because the DoS
     cost is in parsing them all, regardless of kind.
   - any polyline with `vertices.length > maxVertices` → `TOO_COMPLEX`. Bounds the DoS surface a
     single pathological entity presents (parent § Security Model).
3. **Extract only the supported kinds** (`LWPOLYLINE`, `POLYLINE`, `CIRCLE`); every other entity
   type becomes a `RawUnsupportedEntity { type, handle }` (R3 renders `UNSUPPORTED_ENTITY`
   warnings — **never silently dropped**, parent invariant). `LINE`/`ARC` land here too (open-segment
   stitching is out of scope).
4. **Coerce the handle** — `String(entity.handle)` for every entity (R1 · C2 gotcha: the runtime
   handle is a string like `"2A"`, but a missing handle gets a numeric fallback; the `.d.ts` even
   types it `number`). Guarantees our `sourceEntityHandle` column always gets a string.
5. **Normalize units to mm.** Read `dxf.header["$INSUNITS"]` (a number) → a mm scale factor via a
   **lookup object** `INSUNITS_TO_MM: Record<number, number>` (not a `switch` — trivial to extend
   with more DXF unit codes), scale every coordinate + radius. Mapping (DXF INSUNITS codes):

   | `$INSUNITS`            | unit       | ×factor to mm                      |
   | ---------------------- | ---------- | ---------------------------------- |
   | `4`                    | millimetre | 1                                  |
   | `5`                    | centimetre | 10                                 |
   | `6`                    | metre      | 1000                               |
   | `1`                    | inch       | 25.4                               |
   | `2`                    | foot       | 304.8                              |
   | `0` / absent / unknown | unitless   | **1 (assume mm)** — parent default |

   Unknown/absent → assume mm (fabrication default, parent § Units); `normalizedUnit` is always
   `"mm"`. No "assumed units" warning (not in the parent's warning taxonomy) — the assumption is
   documented, not surfaced per-file.

**Error-code distinction (defined so contributors classify consistently):**

- **`UNREADABLE`** — the library **cannot parse the DXF document**: `parseSync` returns `null` or
  throws _during parsing_ (corrupt/truncated/non-DXF/UTF-16 bytes). The input is not valid DXF.
- **`PARSER_ERROR`** — parsing **succeeded**, but the adapter hit an **unexpected internal
  condition afterward** (extraction/normalization threw on a shape we didn't anticipate — effectively
  an adapter bug or an unforeseen library quirk). Distinct from `UNREADABLE`: the document was
  readable; _our_ handling of it failed.
- **`TOO_COMPLEX`** — a deliberate cap trip (above), not an error in the input's validity.

**Deliberate boundaries:**

- **The adapter does NOT detect parts.** It reports `closed` **as the DXF flag says**; it does not
  decide whether a ring truly closes (the first==last-vertex-within-tolerance case is an R3
  detection concern). It does not build polygons, compute winding, collapse duplicates, or compute
  bounding boxes — all R3. R2 is faithful extraction + unit normalization only.
- **Vertex order is preserved exactly as read** from the DXF (no reordering) — R3's winding
  normalization relies on the original traversal order.
- **Z is ignored, not validated.** A 3D coordinate is projected to X/Y (`(0,0,100)` → `(0,0)`); a
  non-zero Z never fails the parse. X/Y are still scaled to mm.
- **No `parserVersion`/`adapterVersion` field — deferred (YAGNI).** The parent's "version-comparable"
  goal is served by the parser's **purity** (diff two adapter outputs externally), not by embedding a
  version in `RawGeometry`. A version tag is added only when parser versioning is an actual need
  (e.g. stored-output comparison across a lib swap); until then it's dead metadata. Flagged as a
  conscious omission.
- **`RawGeometry` is not a `ParsedDrawing`.** No `DetectedPartCandidate`, no `boundingBox`, no
  warnings (R3 produces those from `unsupported` + its detection pass). Keeping the two types
  distinct keeps the parser adapter free of any detection policy.
- **Circle stays a circle.** The circle→polygon approximation (`DXF_CIRCLE_SEGMENTS`) is R3; R2
  carries `center`+`radius` untouched.

### 3. Parse-cap env — typed, not magic values

Three vars in `src/config/env.ts`, matching the existing `MAX_UPLOAD_*` style
(`z.coerce.number().int().positive().default(...)`), documented in `.env.example`:

| var                   | default | consumed by            | purpose                                           |
| --------------------- | ------- | ---------------------- | ------------------------------------------------- |
| `MAX_DXF_ENTITIES`    | `20000` | `DxfParser` (R2)       | total-entity cap → `TOO_COMPLEX` (DoS bound)      |
| `MAX_ENTITY_VERTICES` | `10000` | `DxfParser` (R2)       | per-polyline vertex cap → `TOO_COMPLEX`           |
| `DXF_CIRCLE_SEGMENTS` | `64`    | `detectParts` (**R3**) | circle→polygon segment count (added now, used R3) |

- **Pure modules never read env.** The values are injected at the DI call site (R4) into
  `createDxfParser({ maxEntities, maxVertices })` and (R3) `detectParts(_, { circleSegments })` —
  the same discipline as FT-030's upload limits (`limits` passed into `createUploadService`). The
  adapter/detector take plain numbers; they don't import `@/config/env`.
- **`DXF_CIRCLE_SEGMENTS` is added here but wired in R3** — env is boot-validated infra, cheapest to
  introduce as one group. Flagged so it isn't mistaken for dead config.
- Defaults are generous-but-bounded for the MVP and tunable per-environment; the upload byte cap
  (FT-030) already bounds file size, so these bound _structural_ complexity within that size.

---

## Commit 1 — `StorageService.get` on the interface + both drivers

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/server/storage/types.ts` — add `get` to the `StorageService` interface; extend
   `StorageErrorCode` with `NOT_FOUND` + `READ_FAILED`; add their `MESSAGES` entries (user-safe:
   e.g. `NOT_FOUND` → "The requested object was not found.", `READ_FAILED` → "Failed to read the
   object.").
2. `src/server/storage/drivers/fs.ts` — implement `get`: `readFile(resolve(key))` → `ok(bytes)`;
   `catch` → `ENOENT` (`(cause as NodeJS.ErrnoException).code === "ENOENT"`) → `NOT_FOUND`, else
   `READ_FAILED`.
3. `src/server/storage/drivers/s3.ts` — implement `get`: `GetObjectCommand`, await
   `res.Body?.transformToByteArray()` → `ok(bytes)`; generalize `classify` to accept the
   reached-backend code so `404 → NOT_FOUND`, other status → `READ_FAILED`, no response →
   `SERVICE_UNAVAILABLE`. Import `GetObjectCommand` (SDK dependency stays in this file).
4. Update the interface doc comment noting `get` completes the read/write/delete triad.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm test` pass. New driver unit tests (below) green. `get` never
  returns a raw SDK/`fs` string — only the normalized `StorageError` (cause kept for server logs).

**Commit**

```
feat(storage): add StorageService.get with NOT_FOUND/READ_FAILED on both drivers
```

---

## Commit 2 — Parse-cap env + `DxfParser` port + adapter (dxf-parser isolated)

**Time:** 1 day · **Complexity:** 3/5

**Steps**

1. `src/config/env.ts` — add `MAX_DXF_ENTITIES`, `MAX_ENTITY_VERTICES`, `DXF_CIRCLE_SEGMENTS`
   (`z.coerce.number().int().positive().default(...)`); document all three in `.env.example` with the
   defaults + which R consumes each.
2. `src/server/dxf/types.ts` — the `DxfParser` port + `DxfParserConfig` (below) +
   `RawGeometry`/`RawEntity`/`RawPolyline`/`RawCircle`/`RawUnsupportedEntity`/`RawPoint` +
   `ParseError` (+ a `parseError(code, cause?)` constructor mirroring `storageError`, but with no
   `message`). **No `dxf-parser` import in this file** — types only.

   ```ts
   interface DxfParserConfig {
     readonly maxEntities: number
     readonly maxVertices: number
   }
   // createDxfParser(config: DxfParserConfig): DxfParser  — named config, not inline positional
   ```

3. `src/server/dxf/insunits.ts` — the pure `INSUNITS_TO_MM: Record<number, number>` lookup + a
   `insunitsToMm(code: number | undefined): number` wrapper (unknown/absent → `1`). Tiny, separately
   testable, trivially extendable with more unit codes.
4. `src/server/dxf/dxf-parser.ts` — `createDxfParser(config: DxfParserConfig): DxfParser`. The
   **only** file importing `dxf-parser`. Implements decode → `parseSync` → cap check → extract
   supported kinds + collect `unsupported` (both in original order) → `String(handle)` → scale by
   `insunitsToMm`. Wrap the library `parseSync` in `try/catch`: `null`/throw → `UNREADABLE`; a throw
   _after_ successful parse, during extraction/normalization → `PARSER_ERROR`; caps → `TOO_COMPLEX`
   (per the error-code distinction above). Document the UTF-8 encoding assumption in a comment.
5. `src/server/dxf/index.ts` — barrel exporting the port type, `DxfParserConfig`, `RawGeometry`
   (+ friends), and `createDxfParser`. **Not wired into `server/di.ts`** — R4 wires the singleton with
   `{ maxEntities: env.MAX_DXF_ENTITIES, maxVertices: env.MAX_ENTITY_VERTICES }` when `ParseService`
   consumes it. (Note in the doc so the unused-until-R4 state is intentional.)

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` pass. **No `dxf-parser` import outside
  `src/server/dxf/dxf-parser.ts`** (grep). The port surface contains no library type. Unit tests
  (below) green against fixtures.

**Commit**

```
feat(dxf): add DxfParser port + adapter (unit-normalized RawGeometry) and parse-cap env
```

---

## Edge Cases

- **Object missing on read** (`get`) → `NOT_FOUND`; R4 maps it to a parse failure (the row exists,
  the object doesn't — a data fault, logged), never a silent empty parse.
- **Non-DXF / corrupt bytes** that passed FT-030's sniff → `parseSync` throws/`null` → `UNREADABLE`.
- **Empty but valid DXF** (no entities) → `ok(RawGeometry{ entities: [], unsupported: [] })` — a
  **success** at this layer; R3/R4 turn it into `PARSED` with 0 parts (parent: empty = success).
- **Entity/vertex over cap** → `TOO_COMPLEX`, fast, before heavy extraction.
- **`$INSUNITS` absent / `0` / unknown code** → assume mm (factor 1); `normalizedUnit: "mm"`.
- **Handle missing / numeric** → `String(handle)` yields a stable string (e.g. `"12"`); provenance
  only, so a fabricated numeric handle is acceptable (uniqueness is not enforced — R1).
- **POLYLINE with separate `VERTEX` entities** → `dxf-parser` already collects them into
  `entity.vertices`; the adapter reads that (no manual `VERTEX` stitching). Verified in R1 · C2.
- **3D coordinates / non-zero Z** → Z is dropped (2D nesting); X/Y scaled to mm. (Genuinely 3D parts
  are out of scope.)
- **Closed flag vs geometry mismatch** (flag says open but ring closes, or vice-versa) → reported
  `as the flag says`; reconciling within tolerance is R3, not R2.

---

## Test Requirements

Per the R-doc convention (Unit / Integration / E2E).

### Unit

- **`StorageService.get` — `fs` driver** (`fs.test.ts`, real temp dir): `put` then `get` returns the
  **same bytes**; `get` on a missing key → `NOT_FOUND`; (best-effort) an unreadable path →
  `READ_FAILED`.
- **`StorageService.get` — `s3` driver** (`s3.test.ts`, stubbed `client.send`, no network): a stub
  whose `Body.transformToByteArray()` resolves → `ok(bytes)`; a thrown error with
  `$metadata.httpStatusCode: 404` → `NOT_FOUND`; with another status → `READ_FAILED`; with no
  `$metadata` → `SERVICE_UNAVAILABLE`.
- **`insunitsToMm`** — each mapped code → correct factor; absent/`0`/unknown → `1`.
- **`DxfParser` adapter** (`dxf-parser.test.ts`, fixtures under `server/dxf/__fixtures__/`): closed
  `LWPOLYLINE` → one `RawPolyline` (`closed: true`, right vertices, mm); `POLYLINE` with `VERTEX`
  children → vertices collected; `CIRCLE` → `RawCircle` (center/radius, mm); a mixed file with
  `LINE`/`TEXT` → those appear in `unsupported`, not `entities`; `$INSUNITS` = inch (`1`) → coords
  ×25.4; `$INSUNITS` absent → coords unscaled (mm); **over `maxEntities`** → `TOO_COMPLEX`; a
  polyline **over `maxVertices`** → `TOO_COMPLEX`; garbage bytes → `UNREADABLE`; handle emerges as a
  **string** (incl. the numeric-fallback case). No `dxf-parser` type appears in any assertion (the
  boundary is library-agnostic).

### Integration

- _None_ — `get` on the `fs` driver is exercised with a real temp dir in the unit suite; the S3
  driver is stubbed (no live bucket in CI). A live-bucket smoke test is deferred (FT-030 precedent).

### E2E

- _None at R2_ — no user-facing surface yet (arrives R6).

---

## Definition of Done for R2

- [ ] `StorageService.get(key) → Result<StorageBody, StorageError>` on the interface; `NOT_FOUND` +
      `READ_FAILED` added to `StorageErrorCode` + `MESSAGES`. _(C1)_
- [ ] `fs` + `s3` drivers implement `get` (fs: `ENOENT`→`NOT_FOUND`; s3: `404`→`NOT_FOUND`, category
      classify), returning `Uint8Array`; SDK stays isolated in `s3.ts`. _(C1)_
- [ ] `MAX_DXF_ENTITIES`, `MAX_ENTITY_VERTICES`, `DXF_CIRCLE_SEGMENTS` typed in `env.ts` + documented
      in `.env.example`. _(C2)_
- [ ] `DxfParser` port + `RawGeometry`/`ParseError` types (library-agnostic) in `server/dxf/`;
      adapter over `dxf-parser` in **one** file (decode, caps→`TOO_COMPLEX`, extract supported +
      collect `unsupported`, `String(handle)`, `$INSUNITS`→mm). _(C2)_
- [ ] `dxf-parser` imported **only** in `server/dxf/dxf-parser.ts` (grep clean); no library type on
      the port surface. _(C2)_
- [ ] `DxfParser` **not** wired into `server/di.ts` (intentional — R4 wires it with the env caps). _(C2)_
- [ ] Unit tests green (storage `get` both drivers, `insunitsToMm`, adapter fixtures incl. caps +
      unit scaling + unreadable + handle-as-string). _(C1/C2)_
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`, `format:check` pass.

**Status: R2 COMPLETE (2026-07-05) — both commits implemented; uncommitted (user commits).**

> **Next:** R3 — `detectParts(rawGeometry, { circleSegments }) → ParsedDrawing` (pure): one
> `DetectedPartCandidate` per closed entity, circle→polygon, CCW/no-repeat normalization, bbox,
> `warnings` from `unsupported` + open/degenerate; plus `polygonToSvgPath`.
