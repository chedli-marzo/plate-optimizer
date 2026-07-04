# FT-020 · R5 — Projects list UI

**Parent:** [02-projects.md](02-projects.md) → Requirement R5
**Depends on:** R4 (`projectService` via `di`, `createProjectAction`, `projectErrorPresentation`,
`PROJECT_ROUTES`), R3 (`projectValidators`), FT-010 (the `(dashboard)` layout guard, the
RHF-form-with-Server-Action-prop + shadcn + i18n conventions this mirrors). The dashboard
reads/writes through the service + Server Actions, **not** the public `GET /api/projects`.
**Goal:** the dashboard **projects list** — a Server Component that lists the caller's
projects (name, status, updated), an All/Active/Archived filter, cursor "load more", and a
`NewProjectDialog` to create one. Read + create only; **rename/archive/restore/delete UI
is R6** (the overview page).

> **Branch:** `feat/ft-020-r5-list-ui` (off `develop`).
> Three commits — each self-contained, leaves the repo working.

---

## Design

### Layering

- **Server Component page** (`page.tsx`) — guarded by the `(dashboard)` layout (+ its own
  `requireUser` for a direct-render path), reads **page 1** straight from
  `projectService.list` (`@/server/di`) — no client fetch waterfall for first paint. The
  list URL's **only** state is `?filter=`; `limit`/`cursor` are owned by the load-more
  action, never the page URL (see § URL & search params).
- **Client components** (`modules/projects/components/`) own only interactivity: the filter
  tabs (update the URL), "load more" (append the next page), and the create dialog/form.
  Each takes its Server Action as a **prop** (mirrors `UpdateNameForm`), so module
  components stay decoupled from the app layer.
- **No business logic in the UI** — the page calls the service; the dialog calls the action;
  ownership/validation already happened server-side (R2–R4).

### Pagination — first page server-rendered, "load more" via a Server Action

`page.tsx` renders page 1 by calling `projectService.list` **directly** (it is already on the
server — no action/HTTP hop for first paint) and hands `{ items, nextCursor }` to a client
`ProjectList`. "Load more" (shown only while `nextCursor !== null`) calls a
**`loadMoreProjectsAction`** Server Action (passed as a prop): it does `requireUser()` →
validate (`listQuery`) → `projectService.list(...)` → returns `{ items, nextCursor }`; the
client **appends**. A filter change navigates the URL (`?filter=`), re-rendering page 1
server-side for that scope (accumulation resets, correctly).

**Why a Server Action, not the app's own `GET /api/projects`.** The dashboard shouldn't
fetch its own REST API — that sends an in-process call back out through HTTP just to reach
the same service. A Server Action reuses the **same `requireUser`, `projectErrorPresentation`
mapping, logging, and DI** as every mutation, with no second transport to maintain. The
result is a clean split: **the REST API is the public/programmatic surface; the dashboard is
entirely Server-Component (reads) + Server-Action (incremental reads + mutations) driven,
both over the one `ProjectService`.** `loadMoreProjectsAction` lives beside the R4 mutations
in `app/(dashboard)/dashboard/projects/actions.ts`:

```ts
export type LoadMoreProjectsResult =
  | { ok: true; items: Project[]; nextCursor: string | null }
  | { ok: false; error: string }
// requireUser → projectValidators.listQuery.safeParse(input) → projectService.list → map
loadMoreProjectsAction(input: { filter: ProjectFilter; cursor: string; limit?: number })
```

### URL & search params — validate, then **canonicalize** (no silent repair)

The list is addressable by `filter` only. The page must **not** silently reinterpret a
malformed URL — `?limit=50000` becoming a 20-row page would make two URLs name the same
resource. Instead:

1. **Explicit adapter, not raw `searchParams` into Zod.** Next's `searchParams` values are
   `string | string[] | undefined`; feed named scalars, so an unexpected array fails
   validation rather than sneaking through:

   ```ts
   const parsed = projectValidators.listQuery.safeParse({ filter: sp.filter })
   ```

   Only `filter` is read from the URL (the page always requests the default first-page
   `limit`, no `cursor`). `limit`/`cursor` in the URL are not part of the contract.

2. **Canonicalize by redirect.** Derive the canonical path from the validated filter —
   default `active` omitted (`/dashboard/projects`), otherwise `?filter=archived|all` — and
   drop any stray `limit`/`cursor`. If the requested URL isn't already canonical (invalid
   filter, redundant `?filter=active`, or stray params), **`redirect()` to the canonical
   URL** rather than rendering the repaired result in place. One URL per resource;
   bad/dirty URLs 302 to the clean one. (`notFound()` is reserved for a bad `[projectId]`
   in R6 — a missing _collection view_ is a dirty URL, not a 404.)

### Components (all i18n, dark-mode, responsive; no hardcoded strings)

- `app/(dashboard)/dashboard/projects/page.tsx` — Server Component: guard → parse
  `searchParams` (listQuery) → `projectService.list` → render header, `ProjectFilterTabs`,
  `NewProjectDialog` trigger, and either `ProjectList` or `ProjectsEmptyState`.
- `app/(dashboard)/dashboard/projects/loading.tsx` — skeleton (shadcn `Skeleton`) for the
  table while the Server Component streams.
- `modules/projects/components/project-list.tsx` — **client**: seeded with the server's
  page 1 + the current filter; renders the table and the "Load more" button, which calls the
  `loadMoreProjectsAction` prop and appends the returned page.
- `modules/projects/status-presentation.ts` — a pure `Record<ProjectStatus, { labelKey;
variant }>` mapper (no JSX), mirroring R4's `projectErrorPresentation`. Keeps presentation
  data out of the component and gives compile-time exhaustiveness.
- `modules/projects/components/project-status-badge.tsx` — a trivial component: looks up
  `statusPresentation[status]` and renders a shadcn `Badge` with the variant + the
  translated `labelKey` (`projects.status.*`).
- `modules/projects/components/project-filter-tabs.tsx` — **client**: All/Active/Archived,
  writes `?filter=` via `useRouter`/`usePathname` (keeps the URL canonical).
- `modules/projects/components/new-project-dialog.tsx` — **client**: shadcn `Dialog` + RHF
  form (`projectValidators.create`, `zodResolver`) calling `createProjectAction` (prop). On
  success: close + `router.push(PROJECT_ROUTES.detail(id))` — **no success toast** (a toast
  fired right before navigating is cut off by the route change; the R6 destination owns the
  "created" feedback). The **error** path keeps a toast / inline field error.
- `modules/projects/components/projects-empty-state.tsx` — no projects → "create your
  first" CTA opening the dialog. (No shared `EmptyState` exists yet; keep this local — a
  shared one can be extracted when a second feature needs it.)

### New shadcn primitives

`table` and `badge` are **not** in `shared/components/ui` yet — add them (shadcn generators,
same style as the existing primitives). Everything else (card, dialog, form, input, button,
skeleton, sonner) already exists.

### Status badge

`statusPresentation: Record<ProjectStatus, { labelKey; variant }>` (5 states) → label +
tone: `DRAFT` (neutral), `FILES_UPLOADED` / `PARTS_READY` / `NESTED` (in-progress tones),
`REPORT_READY` (success). Labels are i18n (`projects.status.DRAFT` …
`projects.status.REPORT_READY`); the UI label for `REPORT_READY` is "Report generated"
(parent Domain Model). The mapper is the single source; the badge component only looks up
and renders — no `switch`, no presentation logic in JSX.

### i18n

Add a `projects.list.*` block (title, description, `columns.*`, `filters.{all,active,
archived}`, `loadMore`, `empty.{title,description,cta}`, `new.{trigger,title,description,
nameLabel,submit}`) and `projects.status.*` (5) to `messages/en.json` + `fr.json`. Reuse
`projects.validation.*` (field errors) and `projects.errors.*` (action errors) from R3/R4.

---

## Commit 1 — primitives + status badge

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. Add shadcn `table` + `badge` to `src/shared/components/ui/`.
2. `modules/projects/status-presentation.ts` — `statusPresentation: Record<ProjectStatus,
{ labelKey: string; variant: … }>` (a new status fails to compile).
   `project-status-badge.tsx` — trivial lookup + render.
3. `messages/*` — add `projects.status.*` (5 keys), both catalogs.
4. Unit test — `statusPresentation` covers every `ProjectStatus` with a `projects.status.*`
   `labelKey` + a variant (pure map, no render harness needed before R7).

**Verify** — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`, `pnpm test`.

**Commit**

```
feat(projects): add table/badge primitives and the project status badge
```

---

## Commit 2 — the list page (read-only)

**Time:** one day · **Complexity:** 3/5

**Steps**

1. `page.tsx` (Server Component): `requireUser` → validate `{ filter: sp.filter }` via
   `projectValidators.listQuery` → **canonicalize** (redirect to the clean URL if the
   requested one is invalid / non-canonical / has stray `limit`/`cursor`) →
   `projectService.list(user.id, query)` → render header, `ProjectFilterTabs`, and
   `ProjectList` (page 1) or `ProjectsEmptyState`. A service error renders a non-leaking
   inline error (localized, no `cause`).
2. `loadMoreProjectsAction` added to `actions.ts` — `requireUser` → validate `listQuery` →
   `projectService.list` → `{ ok: true, items, nextCursor } | { ok: false, error }`.
3. `loading.tsx` — table skeleton.
4. `ProjectList` (client) — table (name, `ProjectStatusBadge`, updated-at); "Load more"
   calls `loadMoreProjectsAction` with the current filter + `nextCursor` and appends, while
   `nextCursor` is non-null.
5. `ProjectFilterTabs` (client) — All/Active/Archived → `?filter=`.
6. `ProjectsEmptyState` — empty list (per filter): "create your first" / "no archived
   projects".

**Verify** — full gate set.

**Commit**

```
feat(projects): add the projects list page with filter and load-more
```

---

## Commit 3 — create dialog

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `NewProjectDialog` (client) — shadcn `Dialog` + RHF (`projectValidators.create`,
   `zodResolver`); submit → `createProjectAction` (passed from the page). Field errors from
   the shared validator keys; a rejected action shows its `projects.errors.*` message
   (`sonner` toast / inline). On success: close + `router.push(PROJECT_ROUTES.detail(id))` —
   **no success toast** (cut off by navigation; R6 owns the created-feedback).
2. Wire the dialog trigger into the page header and the empty-state CTA.

**Verify** — full gate set.

**Commit**

```
feat(projects): add the new-project dialog
```

---

## Edge Cases

- **No projects** → empty state with a create CTA; **empty under Archived** → a distinct
  "no archived projects" message (not the first-run CTA).
- **Invalid / non-canonical URL** (bad `?filter=`, redundant `?filter=active`, stray
  `?limit=`/`?cursor=`) → the page **redirects to the canonical URL** — never silently
  reinterprets in place (one URL per resource). A malformed cursor reaching
  `loadMoreProjectsAction` → service `INVALID_CURSOR` → `errors.invalidCursor`, surfaced as
  "couldn't load more".
- **Load-more race / stale filter** → each fetch carries the current filter; a filter change
  resets accumulation via the URL re-render.
- **Create rejected** (validation or service error) → inline field error / toast; the dialog
  stays open with the entered value. Duplicate names are allowed (parent) — never blocked.
- **Service/DB error on list** → localized inline error, `cause` never rendered.
- **Long names / many rows** → table cell truncates; layout responsive (cards on narrow
  screens if needed). Dark mode verified.

---

## Test Requirements

### Unit (Vitest)

- `statusPresentation` — every `ProjectStatus` maps to a `projects.status.*` label key +
  variant (no `undefined`); compile-time exhaustiveness.
- `loadMoreProjectsAction` (mocked service + `requireUser`, like the R4 action tests) —
  forwards the session `userId`; validates the query; returns `{ items, nextCursor }` on ok;
  maps a service error (incl. `INVALID_CURSOR`) to its i18n key; rejects an unauthenticated
  call (redirect propagates).
- `page.tsx` canonicalization — a bad/redundant/stray-param URL triggers a `redirect()` to
  the canonical URL (assert the redirect target); a canonical URL renders and passes the
  right query to the service.

### Integration (Vitest)

- The public `GET /api/projects` route is covered by R4. R5's reads go through the Server
  Action + service directly, so R5 adds no new HTTP surface.

### E2E (Playwright, R7)

- Create via the dialog → appears in the list; filter All/Active/Archived; "Load more"
  appends a second page. Part of the R7 create→list→overview→lifecycle flow.

---

## Definition of Done for R5

- [x] `page.tsx` Server Component: guarded; validates `filter` via `listQuery` and
      **redirects invalid/non-canonical URLs to the canonical one** (no silent repair);
      reads page 1 from `projectService.list`; renders filter tabs, list/empty, dialog trigger.
- [x] `loading.tsx` skeleton; `ProjectsEmptyState` (first-run + empty-archived variants).
- [x] `loadMoreProjectsAction` in `actions.ts` (requireUser → validate → service → mapped
      result); `ProjectList` (client) — table + "Load more" appending via that action (the
      dashboard never fetches its own REST API).
- [x] `ProjectFilterTabs` — All/Active/Archived via `?filter=`.
- [x] `status-presentation.ts` — `Record<ProjectStatus, …>` (exhaustive); `ProjectStatusBadge`
      is a trivial lookup + render (no `switch`, no presentation logic in JSX).
- [x] `NewProjectDialog` — RHF + `projectValidators.create` + `createProjectAction`; on
      success navigate (no success toast — R6 owns it); field/action errors localized.
- [x] `table` + `badge` primitives added.
- [x] `messages/en.json` + `fr.json` — `projects.list.*` + `projects.status.*`; no hardcoded
      user-facing strings; no orphaned key.
- [~] Dark mode + responsive: built with semantic tokens + responsive layout (no hardcoded
  colors); loading + empty + error states present. **Visual pass across both themes +
  breakpoints deferred to R7** (no browser verification yet).
- [x] No business logic in the UI (page → service, dialog → action).
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test` (204) pass; `pnpm format:check`
      passes after the pre-commit Prettier normalizes `new-project-dialog.tsx`.

**Status: R5 IMPLEMENTED (2026-07-04).** C1 committed (`ad02629`, on `feat/ft-020-r5-list-ui`);
C2 + C3 implemented and **pending commit** (user is reviewing). Gates green; only Prettier on
`new-project-dialog.tsx` applies at commit-time via the hook. 204 tests.

### Deviations from the plan (accepted)

- **Empty-state CTA = a second `NewProjectDialog` instance** passed via its `action` slot
  (reusable `triggerLabel`), rather than one dialog shared by two triggers — simpler, no
  lifted open-state.
- **`ProjectList`'s `loadMore` prop type is declared locally** (not imported from
  `actions.ts`) so the module component doesn't depend on the app layer; the action is
  structurally assignable.
- **No `success` badge variant** (theme has no success token; CLAUDE.md forbids hardcoded
  colors) — `REPORT_READY` → `default` (primary) as the "done" highlight.
- **Dates via next-intl `useFormatter`** (locale-stable, avoids an SSR/client hydration
  mismatch) rather than `toLocaleDateString`.
- **Project-name links to `PROJECT_ROUTES.detail(id)`** which 404s until R6 builds that
  page — expected mid-feature (single branch, not deployed until R7).

> **Next:** R6 — project overview page (`[projectId]`) with the status stepper and the
> lifecycle actions (inline rename, archive/restore, destructive delete confirm) over the
> R4 Server Actions.
