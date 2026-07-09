# FT-040 · R6 — Review UI (project detail)

**Parent:** [04-dxf-parsing.md](04-dxf-parsing.md) → Requirement R6
**Depends on:** R5 (`parseAction` / `confirmPartAction` / `updateConfirmedPartAction` /
`deleteConfirmedPartAction` + the `parts`-namespace **keys** they return), R4 (`DetectedPartView` /
`ConfirmedPartView` read-models via the service; `partErrorPresentation`; `confirmPartFieldsSchema`),
R3 (`polygonToSvgPath`, the geometry contract), FT-030 · R6 (the `UploadedFileList` / `FileStatusBadge`
/ `DeleteFileButton` patterns this mirrors), FT-020 · R6 (the project-detail RSC + `RenameProjectField`
inline-edit + `ProjectLifecycleActions` `AlertDialog` patterns)
**Goal:** the **review UI** on `[projectId]` — the user-facing surface that turns the R1–R5 pipeline
into a workflow: **parse / re-parse** each file, review its **detected parts** (SVG preview + bounding
box + source-entity badge), **confirm** them into `ConfirmedPart`s, and **edit / delete** those
confirmed parts. Plus the honest **loading / empty / FAILED / warnings** states. **No new business
logic, no new service method, no new route** — every mutation goes through an R5 Server Action passed
as a **prop**; every read goes through `parseService` **server-side** in the RSC (ADR-012: no
`@/server/di` in a component).

> **Branch:** `feat/ft-040-r6-review-ui` (off `develop`; per `CONTRIBUTING.md`). Each section is **one
> commit** — self-contained, leaves the repo working (a component built but not yet mounted still
> compiles + unit-tests; C4 mounts them — the FT-020/030 precedent).

> No migration, no new dependency, no env change, no new Zod schema. New: the `parts` i18n namespace
> (`en`/`fr`) + three small presentation maps; the `modules/parts/components/*` leaves; one
> `UploadedFileView` field (`parseError`, exposed for the FAILED state); the page wiring. Reuses the
> R5 actions, the R4 views + `partErrorPresentation` + `confirmPartFieldsSchema`, and the R3
> `polygonToSvgPath` verbatim.

---

## Design

### Architectural constraints (referenced throughout)

These hold for **every** component and the page. Stated once here; sections below reference them
rather than repeat:

- **AC1 — no `@/server/di` in a component.** Components never touch DI (ADR-012).
- **AC2 — reads are server-side via `parseService` in the RSC.** No client `fetch`, no HTTP self-call
  of `GET /api/parts` — that route is the external API, not the dashboard's data source.
- **AC3 — mutations are the R5 actions, passed as props.** A component declares the action's type
  **locally** (the `DeleteFileButton` / `RenameProjectField` precedent) and never imports an action
  module — so it stays app-decoupled and unit-testable with a fake.
- **AC4 — all business rules stay in the service layer. R6 is presentation-only.** Ownership
  (foreign → `NOT_FOUND`), the parse lock, the atomic persist, the geometry copy, the status advance
  — all R4. R6 only renders and calls. If a read shape is awkward, that's a signal to reconsider R4,
  not to add UI-only logic here.

### Boundary map — where R6 sits

```text
RSC  app/(dashboard)/dashboard/projects/[projectId]/page.tsx
  │  requireUser → projectService.get → uploadService.list
  │  parseService.listDetected(userId, fileId)   ← per PARSED file (server-side read)
  │  parseService.listConfirmed(userId, projectId)
  │  passes the R5 actions down as PROPS  ─────────────────────────────┐
  ▼                                                                     ▼
modules/parts/components (isomorphic RSC leaves + a few "use client" islands)
  FileReviewPanel(client) ── ParseFileButton + transient warnings ── {DetectedPartsGrid}(server child)
  DetectedPartsGrid → DetectedPartCard → PartPreview(SVG) + DetectedEntityBadge + ConfirmPartDialog(client)
  ConfirmedPartsTable → row: PartPreview + fields + EditConfirmedPartDialog(client) + DeleteConfirmedPartButton(client)
```

- **Reads (AC2)** — the RSC calls `parseService.listDetected/listConfirmed` directly.
- **Mutations (AC3)** — `parseAction` / `confirmPartAction` / `updateConfirmedPartAction` /
  `deleteConfirmedPartAction` are imported in the **page** (app layer) and threaded into the leaves.
- **Everything else (AC4)** — the service owns it; R6 only renders and calls.

### Data flow on the page (server-side reads)

```text
project = projectService.get(userId, projectId)              // already present (FT-020)
files   = uploadService.list(userId, projectId)              // already present (FT-030)
detectedByFile = Promise.all(                                 // NEW — only for PARSED files
  files.filter(f => f.status === "PARSED")
       .map(f => parseService.listDetected(userId, f.id))
)
confirmed = parseService.listConfirmed(userId, projectId)     // NEW — once per project
```

- **Only PARSED files are read for detected parts** — `UPLOADED` has none yet, `PARSING` is
  mid-flight, `FAILED` shows its error not a (possibly stale) grid. This also bounds the fan-out.
- **Fan-out is bounded + parallel.** One `listDetected` per PARSED file, run with `Promise.all`.
  The file count is already capped by `env.MAX_UPLOAD_FILES` (FT-030), so this is a small, bounded
  N — not an unbounded N+1. _(Flag — alternative: a batch `listDetectedByProject(projectId)` repo
  method to collapse it to one query. Rejected as **YAGNI** for a handful of files; revisit if the
  per-project file cap grows large. **Concretely: if `env.MAX_UPLOAD_FILES` is ever raised past ~50,
  replace the per-file reads with a `listDetectedByProject` repo batch query to avoid N round-trips.**
  Noted so it's a conscious call, not an oversight.)_
- **A detected/confirmed read fault is a section-level inline error, not a page 404** — same posture
  as the existing file-list read: the project resolved, so an infra fault degrades one section, never
  the whole page, and never surfaces `cause`. **Deterministic behavior:** a failed `listDetected`
  renders a localized inline `Alert` **in that file's panel** (the parse button stays usable); a
  failed `listConfirmed` renders the `Alert` **in place of the confirmed table**. Every other section
  renders normally — one section's read fault never blanks another.

### Warnings are transient — surfaced from the parse response only (locked R3/R4 decision)

`ParseWarning[]` rides in the **parse response** (`parseAction` returns `{ ok, detected, warnings }`);
it is **never persisted**. So warnings can only be shown **client-side, right after a parse**, held in
the `FileReviewPanel`'s state — on a cold page load there are none (the DB stores only the resulting
`DetectedPart`s). This is the documented trade-off, surfaced honestly:

- On a successful `parseAction`, `FileReviewPanel` **toasts a summary** (`t("parse.summary", { parts,
warnings })`) and, when `warnings.length > 0`, renders a **dismissible inline warnings list** below
  the file header (each warning: its `warningPresentation` label + optional `entityType`/`handle`).
- `revalidatePath` (in the action) re-renders the **server** `DetectedPartsGrid` with the freshly
  persisted rows; the client panel keeps the transient warnings until dismiss/navigate.
- **No warnings row in the DB, no warnings on a later cold load** — a parse-time diagnostic, gone once
  acknowledged. _(Flag — this is the locked "warnings transient" decision made visible; if
  cold-load-visible warnings are ever wanted, that's a schema change, out of R6.)_
- **A cold reload of a successfully-parsed file that produced only transient warnings intentionally
  displays only the empty detected state — the explanation is available only immediately after
  parsing.** A file made entirely of unsupported entities (e.g. an all-`SPLINE` AutoCAD export) parses
  to `PARSED` with `0` detected parts + N warnings; on the post-parse render the user sees the warnings
  list + summary toast, but a later reload shows a bare `detected.empty` ("No parts detected") with no
  reason. This is the accepted consequence of not persisting warnings — stated here so it doesn't
  surprise a reviewer as a bug. (`north-arrow-2.dxf` in `modules/parts/__fixtures__` is the fixture for
  this branch.)

### 1. `parts` i18n namespace + presentation maps (`modules/parts`)

The `parts` namespace does **not exist yet** — R5's actions/routes already return **keys** into it
(`errors.*`, `validation.*`) that are currently inert. C1 lands the `en`/`fr` entries **and** the UI
labels, so every string the actions and R6 render resolves. Structure mirrors the `uploads` namespace
(`validation` / `errors` / `status` / `list` / …):

```jsonc
"parts": {
  "errors":      { "notFound", "alreadyParsing", "parseFailed", "tooComplex", "invalidFields", "generic" }, // == partErrorPresentation keys (R4)
  "validation":  { "idInvalid", "listScope", "quantityInvalid", "quantityMin", "thicknessPositive", "materialRequired", "materialMax", "rotationRange" }, // == confirmPartFieldsSchema messages (R4/R5)
  "parseError":  { "unreadable", "tooComplex", "parserError" },  // the FAILED-file token (UploadedFile.parseError)
  "warning":     { "title", "unsupportedEntity", "openLoop", "degenerate", "detail" }, // transient parse warnings
  "entity":      { "lwpolyline", "polyline", "circle" },         // source-entity badge label
  "review":      { "title", "description" },                     // the parts section heading
  "parse":       { "parse", "reparse", "parsing", "summary" },   // the parse/re-parse control
  "detected":    { "title", "empty", "confirm", "dimensions" },  // per-file detected grid
  "confirm":     { "title", "description", "submit", "cancel", "fields": { "quantity", "thickness", "material", "rotation" } },
  "confirmed":   { "title", "empty", "columns": { … }, "edit", "delete", "deleteConfirm": { "title", "description", "confirm", "cancel" } }
}
```

- **The `errors.*` + `validation.*` keys must match R4/R5 exactly** — `partErrorPresentation[code].key`
  and every `confirmPartFieldsSchema` message. C1 is where those (currently dangling) keys get backing
  entries. A missing entry would render the raw key — the tests assert the maps' keys all resolve.
- Three tiny **presentation maps** (the `fileStatusPresentation` / `map-part-error` pattern —
  `satisfies Record<Union, …>`, non-enumerating, one source of truth). **Key typing:** use a
  branded template type `type PartsKey = \`parts.${string}\``for the`key`/`labelKey`fields instead
of bare`string`, so a stray `uploads.*` (or any non-`parts`) key is a **compile error**, not a
  runtime dangling key:
  - `parseErrorPresentation` — the FAILED-file token (`"UNREADABLE" | "TOO_COMPLEX" | "PARSER_ERROR"`,
    written by R4's `markFailed`) → `parts.parseError.*` key. **The parts module owns parse
    semantics**, so the token→label map lives here, not in `uploads`.
  - `warningPresentation` — `ParseWarning["code"]` → `parts.warning.*` key.
  - `detectedEntityPresentation` — `DetectedEntityKind` → `{ labelKey, variant }` for the badge.
- **Both `en` and `fr` in the same commit** — no hardcoded string, no untranslated key (DoD).

### 2. Expose `parseError` on `UploadedFileView` (small `uploads` touch — flag)

The FAILED state must show **why** it failed. `UploadedFileView` today **deliberately drops**
`parseError` (its doc: _"`parseError` is an FT-040 internal"_). **R6 is when it stops being internal** —
the token is a **user-safe** enum (`UNREADABLE`/`TOO_COMPLEX`/`PARSER_ERROR`), never a `cause` or a
stack. C1 adds one nullable field:

```ts
export interface UploadedFileView {
  readonly id: string
  readonly name: string
  readonly sizeBytes: number
  readonly status: FileStatus
  readonly parseError: string | null // FT-040 · R6 — user-safe token, mapped via parseErrorPresentation
  readonly createdAt: string
}
// toUploadedFileView: parseError: file.parseError
```

- **Only surfaced when `status === "FAILED"`.** The row renders a `parseErrorPresentation[token]`
  message; a `null`/unknown token falls back to `parts.errors.generic` (never the raw token).
- _(Flag — this is a cross-module change to `uploads`. Justified: the value is user-safe and R6 is its
  first legitimate consumer. Alternative: a separate parts-side file read to fetch the token —
  rejected, it duplicates a read for one string already on the row. Kept minimal: one field, still no
  `storageKey`.)_

### 3. SVG preview (`PartPreview`) — the R3 helper, made visible

`PartPreview` is the **isomorphic** (RSC-renderable) leaf that turns a `Polygon` + `BoundingBox` into
an `<svg>`. It calls **`polygonToSvgPath` unchanged** (R3) for the `d` and supplies the `viewBox` +
the **Y-flip** the helper documented it does **not** do (geometry is Y-up, SVG is Y-down):

```tsx
// bbox → viewBox with the Y axis flipped so the part renders right-way-up.
const w = bbox.maxX - bbox.minX
const h = bbox.maxY - bbox.minY
const pad = /* small fraction of max(w,h) so the stroke isn't clipped */
// group flips Y (scale(1,-1)); viewBox minY becomes -maxY.
<svg viewBox={`${bbox.minX - pad} ${-bbox.maxY - pad} ${w + 2*pad} ${h + 2*pad}`}
     preserveAspectRatio="xMidYMid meet" role="img" aria-label={…}>
  <g transform="scale(1,-1)">
    <path d={polygonToSvgPath(polygon)} className="fill-none stroke-current" vectorEffect="non-scaling-stroke" />
  </g>
</svg>
```

- **Degenerate/empty guard** — an empty polygon (`d === ""`) or a zero-area bbox renders a neutral
  placeholder (a dash/`—`), never a broken `viewBox` (`NaN`/zero width). Detection already filters
  degenerate rings to warnings (R3), but the component defends anyway.
- **Colors via semantic tokens** — `stroke-current` / `text-*` (dark-mode-safe), never a hardcoded
  hex (styling rule). `vectorEffect="non-scaling-stroke"` keeps the outline crisp at any scale.
- **Pad is the sole clip guard — never optimize it to zero.** The `pad` (a small fraction of
  `max(w,h)`) is what keeps the half-stroke inside the `viewBox`; with `non-scaling-stroke` the
  outline has screen-space width, so a zero pad clips at any bbox. Documented here so a later "tighten
  the viewBox" change doesn't silently reintroduce clipping. (No `overflow="visible"` — the pad is the
  intended fix; relying on overflow would leak the stroke past the SVG box into neighbouring cards.)
- **Pure/derived** — no persistence, recomputed each render from the stored polygon (the R3 "SVG is
  derived, not stored" decision).

### 4. Detected parts — grid + card + confirm (`DetectedPartsGrid` / `DetectedPartCard` / `ConfirmPartDialog`)

Per PARSED file, `DetectedPartsGrid` (isomorphic) renders a responsive grid of `DetectedPartCard`s,
each: the `PartPreview`, a `DetectedEntityBadge` (source kind), the bounding-box **dimensions**
(`w × h mm`, formatted), and a **Confirm** button opening `ConfirmPartDialog`.

- **`ConfirmPartDialog`** (`"use client"`) — a `Dialog` + `PartFieldsForm` (§6), submitting through the
  `confirmAction` **prop** (`{ projectId, detectedPartId, ...fields }`). On success: toast, close, the
  new `ConfirmedPart` appears via the action's `revalidatePath`. On error: `toast.error(t(result.error))`,
  dialog stays open. Defaults preload the form: `quantity: 1`, `rotation: 0` (the domain defaults);
  `thickness`/`material` empty (user-supplied — no inference, the parent invariant).
- **Confirming the same part twice is allowed** (locked decision — a confirm creates an _independent_
  `ConfirmedPart`; quantity is the editable field, not a re-confirm count). The card does **not**
  disable Confirm after use; no "already confirmed" state is tracked (there is no hard link — provenance
  is `originDetectedHandle` only). _(Flag — deliberate per the parent's "Confirm semantics".)_
- **Empty**: a PARSED file with `0` detected parts renders `parts.detected.empty` ("No parts detected")
  — a **success** state, not an error (an empty-but-readable DXF; the parent invariant), alongside any
  transient warnings from the parse.

### 5. Confirmed parts — table + edit + delete (`ConfirmedPartsTable` / `EditConfirmedPartDialog` / `DeleteConfirmedPartButton`)

A project-scoped section (below the per-file panels): `ConfirmedPartsTable` (isomorphic) — a `Table`
mirroring `UploadedFileList`. Columns: a small `PartPreview` thumb, quantity, thickness (mm), material,
rotation (°), a per-row **Edit** + **Delete**.

- **`EditConfirmedPartDialog`** (`"use client"`) — a `Dialog` + the **same** `PartFieldsForm` (§6),
  preloaded from the row, submitting through `updateAction` (`{ projectId, id, ...fields }`). Geometry
  is **never** editable (only qty/thickness/material/rotation — the parent invariant).
- **`DeleteConfirmedPartButton`** (`"use client"`) — a destructive `Button` + confirm `AlertDialog`,
  a direct clone of `DeleteFileButton`, through `deleteAction` (`{ projectId, id }`).
- **Empty**: `parts.confirmed.empty` ("Confirm detected parts to prepare for nesting") — the honest
  pre-confirm state; this is also what advances the project to `PARTS_READY` on first confirm (R4).

### 6. Shared `PartFieldsForm` — one form, two dialogs (DRY)

The confirm and edit dialogs submit the **identical** four fields (`confirmPartFieldsSchema`). Extract a
`PartFieldsForm` (`"use client"`) — an RHF form (`zodResolver(confirmPartFieldsSchema)`, the
`RenameProjectField` pattern) rendering the quantity / thickness / material / rotation controls with
field-level messages (`validation.*` keys → `t`). Confirm and edit each wrap it in a `Dialog` and pass
their own submit handler + defaults. **One validation source, one field layout, two call sites** — no
duplicated form markup. Use RHF's `shouldFocusError` (default on) so a blocked submit **focuses the
first invalid field** — the user lands on what to fix instead of hunting for the red message.

### Deliberate decisions (flag)

- **Per-file `FileReviewPanel` (client) with the server `DetectedPartsGrid` as `children`.** The
  RSC-composition pattern: the grid stays a **server** component (reads/renders no client state); the
  client panel owns only the parse trigger + transient warnings and slots the server-rendered grid as
  `{children}`. Keeps the SVG/data rendering on the server; isolates the one genuinely-interactive bit.
- **`parseError` exposed on `UploadedFileView`** — §2. A conscious, minimal cross-module edit.
- **Bounded parallel `listDetected` fan-out, not a batch query** — §Data flow. YAGNI for a capped file
  count; flagged for revisit.
- **Warnings transient, client-only, post-parse** — §Warnings. The locked decision, surfaced honestly.
- **No new service method / route / schema** — R6 is pure presentation over R1–R5 (AC4).
- **`parseAction` from the button, never a `fetch` of `POST /api/parts/parse`** — AC2/AC3.
- **Confirm-twice allowed; no client-side "confirmed" tracking** — §4, the locked confirm semantics.
- **The project page stays the composition root — no shared page loader.** `page.tsx` composes
  `projectService` + `uploadService` + `parseService` directly. A `loadProjectReviewPage` helper is
  **not** introduced: put in `modules/parts` it would span three feature modules and weaken boundaries;
  the RSC page is already the app-layer composition point. _(If this orchestration ever grows large,
  extract an **app-layer** helper — e.g. `app/(dashboard)/dashboard/projects/[projectId]/_lib/load-review-page.ts`
  — never a feature-module service.)_
- **`modules/parts/components` stays flat** — matches the existing `modules/uploads/components` layout;
  a flat list of ~10 leaves is easier to navigate. _(No `cards/` `dialogs/` `forms/` `tables/`
  `previews/` subfolders now — YAGNI. Introduce them only when a second parts feature pushes the count
  past what's comfortable flat.)_

---

## Commit 1 — `parts` i18n namespace + presentation maps + `parseError` on the view

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `messages/en.json` + `messages/fr.json` — add the `parts` namespace (§1 shape). The `errors.*` +
   `validation.*` keys **must** match `partErrorPresentation` + `confirmPartFieldsSchema` exactly.
2. `modules/parts/parse-error-presentation.ts` — `parseErrorPresentation` (token → `parts.parseError.*`),
   `satisfies Record<"UNREADABLE" | "TOO_COMPLEX" | "PARSER_ERROR", { key: PartsKey }>` where
   `type PartsKey = \`parts.${string}\`` (shared by all three maps — a non-`parts` key won't compile).
3. `modules/parts/warning-presentation.ts` — `warningPresentation` (`ParseWarning["code"]` → key).
4. `modules/parts/detected-entity-presentation.ts` — `detectedEntityPresentation`
   (`DetectedEntityKind` → `{ labelKey, variant }`).
5. `modules/uploads/uploaded-file-view.ts` — add `parseError: string | null` + map it in
   `toUploadedFileView`. Update the doc comment (no longer "internal").

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm test`. Map unit tests: each presentation map is total
over its union (compile-time via `satisfies`, runtime spot-check); an i18n test asserts every
`partErrorPresentation`/`warningPresentation`/`parseErrorPresentation` **key resolves** in both `en`
and `fr` (guards the dangling-key risk). `toUploadedFileView` maps `parseError`.

**Commit** — `feat(parts): add parts i18n namespace + detection presentation maps + expose parseError`

---

## Commit 2 — SVG preview + detected-parts grid + confirm dialog

**Time:** 1 day · **Complexity:** 3/5

**Steps**

1. `modules/parts/components/part-preview.tsx` — the isomorphic SVG (§3): `polygonToSvgPath` + Y-flip
   viewBox + degenerate guard + semantic-token stroke.
2. `modules/parts/components/detected-entity-badge.tsx` — `Badge` via `detectedEntityPresentation`
   (the `FileStatusBadge` clone).
3. `modules/parts/components/part-fields-form.tsx` — the shared RHF fields (§6).
4. `modules/parts/components/confirm-part-dialog.tsx` (`"use client"`) — `Dialog` + `PartFieldsForm`,
   `confirmAction` prop (type declared locally), defaults `quantity:1`/`rotation:0`.
5. `modules/parts/components/detected-part-card.tsx` + `detected-parts-grid.tsx` — the card (preview +
   badge + bbox dims + confirm) and the responsive grid + empty state.
6. Unit tests: `part-preview` (valid path + Y-flip viewBox; empty polygon → placeholder, no `NaN`);
   `confirm-part-dialog` (submits fields; success closes; error toasts + stays open — fake action);
   `detected-parts-grid` (renders cards; empty state).

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm test`. Components import no `@/server/di` and no
action module; dark-mode via tokens; SVG has an accessible `aria-label`.

**Commit** — `feat(parts): add SVG part preview + detected-parts grid + confirm dialog`

---

## Commit 3 — confirmed-parts table + edit + delete

**Time:** 1 day · **Complexity:** 3/5

**Steps**

1. `modules/parts/components/edit-confirmed-part-dialog.tsx` (`"use client"`) — `Dialog` +
   `PartFieldsForm` preloaded from the row, `updateAction` prop.
2. `modules/parts/components/delete-confirmed-part-button.tsx` (`"use client"`) — the `DeleteFileButton`
   clone, `deleteAction` prop.
3. `modules/parts/components/confirmed-parts-table.tsx` — the `Table` (preview thumb + fields + edit +
   delete) + empty state; newest-first order comes from the service (R4 `listByProject` `createdAt`
   DESC), rows passed through unchanged.
4. Unit tests: `confirmed-parts-table` (renders rows; empty state); `edit` dialog (submits changed
   fields; success/error paths — fake action); `delete` button (confirm → action; error toasts).

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm test`. Same decoupling + a11y + dark-mode checks.

**Commit** — `feat(parts): add confirmed-parts table with inline edit + delete`

---

## Commit 4 — parse control + transient warnings + wire into the project page

**Time:** 1 day · **Complexity:** 3/5

**Steps**

1. `modules/parts/components/file-review-panel.tsx` (`"use client"`) — the per-file header (name +
   `FileStatusBadge`), the **Parse / Re-parse** button (`parseAction` prop, `useTransition`, label by
   status: `UPLOADED`→parse, `PARSED`/`FAILED`→re-parse), the transient **warnings** list (state from
   the `parseAction` result + toast summary), the FAILED `parseErrorPresentation` alert, and
   `{children}` (the server-rendered `DetectedPartsGrid`).
   **In-flight UX (parse can take many seconds):** disable **only the button** (not the whole panel —
   the warnings list stays dismissible and the grid stays readable) and swap its label to
   `t("parse.parsing")` **"Parsing…"** with a leading spinner — both while `useTransition`'s `isPending`
   is true **and** while `status === "PARSING"` (a cold load mid-parse). A disabled-with-"Parsing…"
   button is clearer than a bare spinner.
2. `app/(dashboard)/dashboard/projects/[projectId]/page.tsx` — add the server reads
   (`listDetected` per PARSED file via `Promise.all`; `listConfirmed` once), render a **Parts review**
   section: a `FileReviewPanel` per file wrapping its `DetectedPartsGrid`, then the
   `ConfirmedPartsTable`. Import the R5 actions + pass them as props. Section-level inline error on a
   failed read (never a page 404, never `cause`).
3. `app/(dashboard)/dashboard/projects/[projectId]/loading.tsx` — extend the skeleton to approximate
   the new parts sections with **fixed counts** (not a generic block): **3** detected-card skeletons
   in a grid + **5** confirmed-table row skeletons. Matches the real layout closely enough to avoid
   a jarring reflow when data lands.
4. Tests: extend `page.test.tsx` (renders panels for PARSED files, the confirmed table, the FAILED
   inline error; a read fault → inline section error, not `notFound`); `file-review-panel` unit
   (parse success → warnings + summary toast; error → toast; PARSING disables the button).

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`, `format:check`. Full page renders
in RSC; only the interactive islands are `"use client"`; responsive (grid collapses, table scrolls);
dark mode; every string translated (`en`/`fr`); no `@/server/di` in any component.

**Commit** — `feat(parts): wire review UI into project detail — parse control, detected grid, confirmed table`

---

## Edge Cases

- **File `UPLOADED` (never parsed)** → panel shows the **Parse** button, no grid, no error.
- **File `PARSING`** → button disabled + spinner; no interleaving (the R4 lock is the real guard —
  a second click hits `ALREADY_PARSING` → `errors.alreadyParsing` toast).
- **File `PARSED`, `0` detected parts** → `parts.detected.empty` (a **success** empty state) + any
  transient warnings; not an error.
- **File `FAILED`** → `parseErrorPresentation[token]` message (unknown/`null` token → `errors.generic`);
  the **Re-parse** button stays available (the lifecycle is re-entrant, R4).
- **Transient warnings** → shown only right after a parse (client state + toast summary); absent on a
  cold reload (never persisted). Dismissible.
- **Re-parse after confirms** → the detected grid regenerates; the confirmed table is **untouched**
  (snapshots survive — the parent invariant); no confirmed row mutates.
- **Confirm the same detected part twice** → two independent `ConfirmedPart`s; allowed by design.
- **Confirm/edit invalid fields** → the RHF `validation.*` field messages block submit before the
  action; the service's `INVALID_FIELDS` is defense-in-depth (→ `errors.invalidFields` toast).
- **Foreign/expired session mid-action** → the action's `requireUser` redirects to `/login` (outside
  the try/catch, R5); a foreign id → `NOT_FOUND` → `errors.notFound` toast (non-enumerating).
- **A `listDetected`/`listConfirmed` infra fault** → inline section error (localized, no `cause`), the
  rest of the page still renders.
- **Degenerate/empty polygon on a stored row** → `PartPreview` placeholder, never a broken SVG.

---

## Test Requirements

Per the R-doc convention (Unit / Integration / E2E).

### Unit

- **Presentation + i18n** (C1): each map (`parseErrorPresentation` / `warningPresentation` /
  `detectedEntityPresentation`) total over its union; **every** `errors.*` / `validation.*` /
  `parseError.*` / `warning.*` key that R4/R5/R6 reference **resolves** in `en` **and** `fr` (guards
  the dangling-key + missing-translation risks). `toUploadedFileView` maps `parseError`.
- **`PartPreview`** (C2): valid polygon → a `path` with the R3 `d` + a Y-flipped `viewBox`; empty/
  degenerate → placeholder, no `NaN` in `viewBox`; has an `aria-label`.
- **`ConfirmPartDialog` / `EditConfirmedPartDialog`** (C2/C3): submit calls the (fake) action with the
  validated fields + ids; success closes + toasts; error toasts + stays open; invalid field blocks
  submit (RHF message shown). Geometry never in the submitted payload.
- **`DetectedPartsGrid` / `ConfirmedPartsTable`** (C2/C3): render rows/cards; empty state when the list
  is empty.
- **`DeleteConfirmedPartButton`** (C3): confirm → action; error → toast, row stays.
- **`FileReviewPanel`** (C4): parse success → warnings rendered + summary toast; error → toast; the
  button is disabled while `PARSING`; label reflects status (parse vs re-parse).

### Integration

- **`page.test.tsx`** (C4, RSC-level with faked services/actions): a PARSED file renders its panel +
  grid; a FAILED file renders the `parseError` inline message; the confirmed table renders its rows;
  a `listDetected`/`listConfirmed` fault → an inline **section** error (not `notFound`, no `cause`);
  a project `NOT_FOUND` still `notFound()`s (unchanged FT-020 behavior).
- **Re-parse preserves confirmed (required regression test)** — render the page with detected+confirmed
  rows, fake a re-parse that returns a **different** detected set, re-render, and assert the
  `ConfirmedPartsTable` rows are **byte-for-byte unchanged** while the `DetectedPartsGrid` reflects the
  new set. Guards the parent invariant (confirmed snapshots survive a re-parse) at the UI boundary; the
  service-side proof lives in R7, but the page must not couple the two.

### E2E

- **Auth-wiring leg only** (the FT-020/030 precedent): an **unauthenticated** GET of
  `/dashboard/projects/[id]` redirects to `/login`. The authenticated review lifecycle is proven at the
  component/handler/service layers, not re-driven through a browser.

---

## Definition of Done for R6

- [ ] `parts` namespace in `en`/`fr` (every R4/R5/R6 key backed); `parseErrorPresentation` +
      `warningPresentation` + `detectedEntityPresentation`; `parseError` on `UploadedFileView`. _(C1)_
- [ ] `PartPreview` (SVG from `polygonToSvgPath` + Y-flip + degenerate guard); `DetectedEntityBadge`;
      `PartFieldsForm`; `ConfirmPartDialog`; `DetectedPartsGrid` + `DetectedPartCard`. _(C2)_
- [ ] `ConfirmedPartsTable` + `EditConfirmedPartDialog` + `DeleteConfirmedPartButton` (edit reuses the
      shared form; delete mirrors `DeleteFileButton`). _(C3)_
- [ ] `FileReviewPanel` (parse/re-parse + transient warnings) + page wiring (server reads, sections,
      actions as props, FAILED inline error) + `loading.tsx`. _(C4)_
- [ ] No `@/server/di` in any component; actions passed as props (types declared locally); reads via
      `parseService` server-side; no HTTP self-call. _(C2–C4)_
- [ ] Loading / empty (no PARSED file, PARSED-with-0-parts, no confirmed) / FAILED / warnings states.
- [ ] Responsive (grid + table); dark mode (semantic tokens, no hardcoded color); i18n `en`/`fr`, no
      hardcoded string; SVG accessible.
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`, `format:check` pass.

**Status: R6 COMPLETE — C1–C4 landed. typecheck / lint / test (546) / build / format all pass.**

> **Implementation notes (deltas from this plan):**
>
> - **Absolute presentation keys.** The branded `PartsKey = \`parts.${string}\`` forces the three R6
maps to hold **fully-qualified** keys, so their consumers (`DetectedEntityBadge`, `FileReviewPanel`warnings/FAILED alert) use a **root**`useTranslations()`, while R5-action-result keys (relative)
use `useTranslations("parts")`. Mixed translators, as flagged.
> - **Three keys added beyond the §1 shape:** `confirm.success`, the `edit.*` dialog block
>   (title/description/submit/success), and `warning.dismiss` — strings the components need that the
>   shape omitted. 271 keys, `en`/`fr` parity.
> - **`statusBadge` passed as a prop** into `FileReviewPanel` (not an `import`) — the service's
>   "`modules/parts` never imports `modules/uploads`" boundary extends to the components; the page
>   (composition root) composes the uploads `FileStatusBadge`.
> - **Zod v4 `z.coerce` fields type `field.value` as `unknown`** in `PartFieldsForm`; bound with a
>   localized `value={field.value as string | number}` cast (not `any`; `handleSubmit` still delivers
>   coerced `ConfirmPartFields`).
> - **Page-test view types** import from the **service** barrel, not the repository (ADR-012
>   `boundaries/dependencies` lints an app-layer repository import).

> **Next:** R7 — tests + wrap-up: the **real-Postgres integration tests deferred from R4** (COLLATE "C"
> ordering, cascade, join-scope, Json round-trips), the `ParseService` lifecycle unit suite
> (regenerate-on-reparse leaves confirmed untouched; confirm copies stored geometry;
> advance-only-on-first-confirm; `ALREADY_PARSING`; ownership → 404), the `DxfParser` fixtures, and the
> acceptance/DoD sweep.
