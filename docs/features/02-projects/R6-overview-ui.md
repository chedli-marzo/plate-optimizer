# FT-020 · R6 — Project overview UI + lifecycle actions

**Parent:** [02-projects.md](02-projects.md) → Requirement R6
**Depends on:** R5 (`PROJECT_ROUTES`, `ProjectStatusBadge`, the list it returns to), R4
(`projectService.get` + the `rename`/`archive`/`restore`/`delete` Server Actions), R2
(the domain state machine + lifecycle guards), FT-010 (the guard + form/dialog/i18n
conventions).
**Goal:** the per-project **overview page** (`[projectId]`) — name, a 5-state workflow
**status stepper**, a summary, and the **lifecycle actions** (inline rename, archive,
restore, delete-with-destructive-confirm) over the R4 actions. This closes the FT-020 UI;
**R7 is tests**.

> **Branch:** `feat/ft-020-r6-overview-ui` (off `develop`).
> Two commits — each self-contained, leaves the repo working.

---

## Design

### Layering & ownership

- **Server Component page** (`app/(dashboard)/dashboard/projects/[projectId]/page.tsx`) —
  guarded by the `(dashboard)` layout (+ `requireUser`). `params` is a Promise (Next 16):
  validate `{ id: params.projectId }` with `projectValidators.idParam`; a non-cuid →
  **`notFound()`** (no DB round-trip). Then `projectService.get(user.id, id)`:
  - `NOT_FOUND` (missing **or** foreign — R2 policy) → **`notFound()`**. No 403, no
    existence leak: a foreign id is indistinguishable from a missing one.
  - other error (`INTERNAL`) → a localized inline error (never the `cause`).
  - ok → render the overview.
- **Client components** own only interactivity (rename field, action confirms). Each takes
  its Server Action as a **prop** (mirrors R5) so module components stay app-decoupled.
- **No business logic in the UI** — the page reads via the service; actions run the R4
  Server Actions; the guards/ownership already ran server-side (R2/R4).

### One status presentation, not a domain export

The stepper needs the states **in order**. Rather than export the domain-internal
`STATUS_ORDER` (which would let the UI reach into `domain/project-status.ts`), promote R5's
`modules/projects/status-presentation.ts` to the **single presentation source**: an ordered
array

```ts
export const STATUS_PRESENTATION = [
  { status: "DRAFT", labelKey: "status.draft", variant: "outline", order: 0 },
  { status: "FILES_UPLOADED", labelKey: "status.filesUploaded", variant: "secondary", order: 1 },
  { status: "PARTS_READY", labelKey: "status.partsReady", variant: "secondary", order: 2 },
  { status: "NESTED", labelKey: "status.nested", variant: "secondary", order: 3 },
  { status: "REPORT_READY", labelKey: "status.reportReady", variant: "default", order: 4 },
] as const satisfies readonly StatusPresentation[]
```

The R5 **badge** keeps its O(1) lookup via a derived record (`statusPresentation`) built
from the array — no consumer churn. The **stepper**, and any future timeline, read the same
array. Exhaustiveness is preserved by a compile-time assertion that every `ProjectStatus`
appears (the `satisfies` + a `Record`-coverage type guard, as R5 already does). The badge, the
stepper, and future views now share one definition; the UI no longer imports a domain internal.

**Stepper** is purely presentational: it reads the array and marks a state complete when
`entry.order <= current.order` (`current` = the project's presentation entry) — no `indexOf`,
no recomputed ordering. Forward-only workflow, so "complete" is the prefix up to the current.

### Which lifecycle actions show — one `availableActions` object

The page computes availability server-side from the domain guards (R2) and passes **one
object** — not three loose booleans — so future actions (Duplicate, Export, Generate report)
slot in without re-threading props:

```ts
availableActions: { archive: boolean; restore: boolean; delete: boolean }
```

- `canArchive(project)` (active) → `archive`.
- `canRestore(project)` (archived, not deleted) → `restore`.
- `canDelete(project)` (not deleted — always true in scope) → `delete`.

The UI never re-derives policy; it only reads the object. (A deleted project is never
reachable here — `get` scopes `deletedAt: null` → `notFound()`.)

### Actions, confirms & post-mutation navigation

Rename + the lifecycle actions run the **R4 Server Actions**:

- **Inline rename** — GitHub-style, **not** always-editable: the header shows the name + an
  **Edit** button; clicking swaps to an RHF input (`projectValidators.rename`) with
  **Save**/**Cancel**. Save → `renameProjectAction`; on success the field leaves edit mode and
  the segment re-renders with the new name (see Revalidation). Errors localized (shared
  validator keys / `projects.errors.*`). Avoids accidental tab-into-editing.
- **Archive / Restore** — behind a confirm `AlertDialog` → the matching action; on success the
  dialog closes and the segment re-renders (status + `availableActions` update in place).
- **Delete** — a **destructive** `AlertDialog` (delete is terminal from the UI). On success:
  **close the dialog first**, then `router.push(PROJECT_ROUTES.list)` — the project is no longer
  viewable, so we leave rather than re-render into a `notFound()`, and we don't navigate with a
  dialog still mounted.

**Revalidation — update R4, don't make every client refresh.** The R4 actions already
`revalidatePath(PROJECT_ROUTES.list)`. For the detail view, extend the rename/archive/restore
actions to **also `revalidatePath(PROJECT_ROUTES.detail(id))`** (they have the id). Invoking a
Server Action from a client then refreshes the affected segment automatically on the response —
so **no `router.refresh()` in the components**, and any future detail consumer is fresh by
construction. This is a small, deliberate R4 change (a `detailId` passed to the shared
`runMutation` tail); delete stays list-only + `push`.

### Summary metadata

The page renders **status**, **created**, **updated**, and — when the project is archived —
**Archived {date}** as metadata (not an action). Otherwise, after archiving, the only visible
signal is the missing Archive button; the archived date makes the state explicit.

### Components

- `app/(dashboard)/dashboard/projects/[projectId]/page.tsx` — Server Component (above).
- `app/(dashboard)/dashboard/projects/[projectId]/loading.tsx` — skeleton.
- `modules/projects/status-presentation.ts` — **promoted** to the ordered `STATUS_PRESENTATION`
  array (single source; badge derives its record from it).
- `modules/projects/components/status-stepper.tsx` — presentational stepper over
  `STATUS_PRESENTATION` (`order`-based completion).
- `modules/projects/components/rename-project-field.tsx` — **client**: GitHub-style inline
  rename (view + Edit → input + Save/Cancel).
- `modules/projects/components/project-lifecycle-actions.tsx` — **client**: an "Actions"
  `DropdownMenu` whose Archive/Restore/Delete items open confirm `AlertDialog`s; takes the
  three actions + the `availableActions` object as props.

### i18n

Add `projects.overview.*` (`back`, `summary.{status,created,updated,archived}`,
`actions.{trigger,rename,archive,restore,delete}`, `rename.{edit,label,save,cancel}`,
`confirm.{archive,restore,delete}.{title,description,confirm}`, `confirm.cancel`) to
`en`/`fr`. Reuse `projects.status.*`, `projects.validation.*`, `projects.errors.*`.

---

## Commit 1 — overview page + status stepper (read-only)

**Time:** one day · **Complexity:** 3/5

**Steps**

1. Promote `status-presentation.ts` to the ordered `STATUS_PRESENTATION` array (`status`,
   `labelKey`, `variant`, `order`); derive the R5 badge's `statusPresentation` record from it —
   no badge/consumer churn; keep the exhaustiveness guard.
2. `status-stepper.tsx` — the 5-state stepper (`order`-based completion), i18n labels.
3. `[projectId]/page.tsx` — guard → validate `idParam` (→ `notFound()`) → `get` (`NOT_FOUND`
   → `notFound()`; `INTERNAL` → inline error) → render name, `ProjectStatusBadge`,
   `StatusStepper`, and a summary (status / created / updated / **Archived {date}** when
   archived), plus a back link to the list.
4. `[projectId]/loading.tsx` — skeleton.
5. Unit tests — `status-stepper` marks exactly the states `≤ current` complete for each
   `ProjectStatus` (exhaustiveness via `STATUS_PRESENTATION`); **page control flow** (mocked
   service + `next/navigation`): `get` → `NOT_FOUND` calls `notFound()`; `INTERNAL` renders the
   inline error (and does **not** call `notFound()`).

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test`.

**Commit**

```
feat(projects): add the project overview page and status stepper
```

---

## Commit 2 — lifecycle actions + inline rename

**Time:** one day · **Complexity:** 3/5

**Steps**

1. **R4 change** — extend the shared `runMutation` tail with an optional `detailId`; when set,
   also `revalidatePath(PROJECT_ROUTES.detail(detailId))`. Pass it from rename/archive/restore
   (they have the id); delete stays list-only. This makes the detail segment refresh on the
   action response — no `router.refresh()` needed downstream.
2. `rename-project-field.tsx` (client) — GitHub-style: view + **Edit** → RHF input
   (`projectValidators.rename`) + **Save**/**Cancel** → `renameProjectAction` (prop); success →
   leave edit mode (segment already refreshed by step 1); errors localized.
3. `project-lifecycle-actions.tsx` (client) — `DropdownMenu` with Archive/Restore/Delete (shown
   per `availableActions`); each opens a confirm `AlertDialog` (Delete uses the destructive
   action). Success: **close the dialog**, then archive/restore rely on the step-1 refresh,
   delete → `router.push(PROJECT_ROUTES.list)`; errors → `toast`.
4. Wire both into the overview page header; pass the R4 actions + the `availableActions` object.
5. Unit tests (mocked actions + `next/navigation`) — rename success leaves edit mode; a rejected
   action maps to its i18n key; delete closes the dialog then navigates to the list; the correct
   items render for an active vs an archived project (from `availableActions`).

**Verify** — full gate set.

**Commit**

```
feat(projects): add project lifecycle actions and inline rename
```

---

## Edge Cases

- **Foreign / missing / non-cuid `projectId`** → `notFound()`, identical for all — no 403,
  no existence leak (R2 policy at the UI boundary).
- **`INTERNAL` on `get`** → localized inline error, `cause` never rendered; not a 404.
- **Archive an already-archived / restore an active project** → the guard hides the action;
  a racing action still returns `INVALID_LIFECYCLE` → localized toast (never a crash).
- **Rename to empty/whitespace/>120** → blocked by the shared validator before the action.
- **Delete** → destructive confirm required; on success the user leaves to the list (the
  project is gone from every view). Re-visiting the old URL → `notFound()`.
- **Concurrent delete then act** → the action returns `NOT_FOUND` → toast; a rejected action
  does not `revalidatePath`, so the segment is not refreshed into a `notFound()`.
- **Long names** → truncate in the header; layout responsive; dark mode verified.

---

## Test Requirements

### Unit (Vitest)

- `status-stepper` — for each `ProjectStatus`, exactly the states `order ≤ current.order` are
  complete; labels resolve to `projects.status.*`.
- `[projectId]/page` (mocked service + `next/navigation`) — `get` → `NOT_FOUND` calls
  `notFound()`; `INTERNAL` renders the inline error and does **not** call `notFound()`.
- `project-lifecycle-actions` / `rename-project-field` (mocked actions + `next/navigation`)
  — rename success leaves edit mode; delete success closes the dialog → `router.push(list)`; a
  rejected action maps to its i18n key; Archive shows only when `availableActions.archive`,
  Restore only when `availableActions.restore`.

### Integration (Vitest)

- Covered by the R4 route/action tests (rename/archive/restore/delete + ownership 404).

### E2E (Playwright, R7)

- Open overview → rename → archive (leaves the default list) → restore → delete (gone) —
  the tail of the R7 create→list→overview→lifecycle flow.

---

## Definition of Done for R6

- [x] `status-presentation.ts` promoted to the ordered `STATUS_PRESENTATION` array (badge
      record derived from it); `status-stepper.tsx` renders the 5-state workflow (`order`-based
      completion), i18n labels, exhaustive over `ProjectStatus`.
- [x] `[projectId]/page.tsx` — guarded; `idParam`/`get` → `notFound()` on non-cuid /
      foreign / missing (non-enumerating); `INTERNAL` → inline error; renders name, badge,
      stepper, summary (incl. **Archived {date}** when archived), back link. `loading.tsx`
      skeleton.
- [x] Inline rename (view + Edit → Save/Cancel) → `renameProjectAction`; shared-validator
      errors; leaves edit mode on success.
- [x] Archive/Restore behind confirm dialogs; **Delete** destructive confirm → close dialog →
      `router.push(list)`; availability from the `availableActions` object.
- [x] R4 rename/archive/restore actions also `revalidatePath(detail(id))` (via `runMutation`'s
      `detailId`) → the detail segment refreshes on the action response; no `router.refresh()`.
- [x] `messages/en.json` + `fr.json` — `projects.overview.*`; no hardcoded strings; no
      orphaned key.
- [~] Dark mode + responsive; loading + error (`INTERNAL`) + confirm states present. (Built
  with tokens/responsive classes; not visually QA'd in a browser — verify in R7.)
- [x] No business logic / ownership decision in the UI.
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test` pass.

**Status: R6 IMPLEMENTED — C1 + C2 done, gates green (223 tests). Pending commit.**

> **Next:** R7 — tests (unit finalization + integration against a migrated DB + the
> Playwright create→list→overview→rename→archive→restore→delete E2E) and FT-020 wrap-up.
