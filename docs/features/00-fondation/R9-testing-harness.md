# FT-000 · R9 — Testing Harness

**Parent:** [00-foundation.md](00-foundation.md) → Requirement R9
**Depends on:** R1–R8 (there must be code to test). Authors the **Test Requirements**
accumulated in the R6/R7/R8 docs.
**Goal:** stand up **Vitest** (unit/integration) and **Playwright** (e2e smoke),
author the foundation's outstanding tests, and wire `test` into CI — so every later
feature ships with a working test harness (architecture §20, tech-stack "Testing").

> **Branch:** `chore/ft-000-r9-testing` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

---

## Design

- **Vitest** for unit + integration (fast, ESM-native, TS, Vite resolver). **Playwright**
  for e2e smoke. Both are locked in `docs/tech-stack.md`; no new decision.
- **Path aliases:** Vitest resolves `@/*`, `@/components/*`, etc. via
  `vite-tsconfig-paths` (single source of truth = `tsconfig.json`), so tests import
  exactly like app code.
- **Environments:** default `node` (server/lib/config logic). React component tests opt
  into `jsdom` per-file via `// @vitest-environment jsdom`. Keeps the fast path fast.
- **`server-only` shim (critical gotcha):** several modules under `src/server/**`
  import `server-only`, which throws outside a React Server Component graph. Vitest
  **aliases `server-only` to an empty module** so those files import cleanly in tests.
- **Test placement:** unit/integration colocated as `*.test.ts` next to the code
  (architecture §20: "unit colocated in modules"); Playwright specs in `tests/e2e/`.
- **Coverage:** V8 provider, reported but **not gated** at foundation (thresholds land
  once feature code exists — avoids a meaningless 100% on a tiny surface).
- **Playwright web server:** e2e runs against a **production build** (real routing,
  JSON logs, `proxy.ts` active). In CI, run `pnpm build` as a **separate step before**
  e2e so a build failure fails fast with the real error — a combined
  `build && start` inside `webServer` would hide a build error behind a confusing
  "server didn't start" timeout. The `webServer.command` is therefore just `pnpm start`
  (locally you may use `pnpm build && pnpm start` for convenience);
  `reuseExistingServer: !process.env.CI`.

---

## Commit 1 — Vitest harness

**Time:** one day · **Complexity:** 3/5

**Steps**

1. `pnpm add -D vitest @vitest/coverage-v8 vite-tsconfig-paths`.
2. `vitest.config.ts` — `plugins: [tsconfigPaths()]`; `test.environment = "node"`;
   `test.globals = true`; `test.include = ["src/**/*.test.ts", "src/**/*.test.tsx"]`;
   `resolve.alias` mapping `server-only` → a local `tests/stubs/server-only.ts` (empty).
   Coverage: provider `v8`, `reporter: ["text", "html"]`, no thresholds.
3. Scripts: `"test": "vitest run"`, `"test:watch": "vitest"`,
   `"test:cov": "vitest run --coverage"`.
4. A sanity test (`src/shared/utils/sanity.test.ts` or similar) to prove the runner +
   alias + `server-only` shim resolve; remove once real tests exist.

**Verify**

- `pnpm test` runs and passes; `@/…` imports resolve; a file importing `server-only`
  loads without throwing.
- `pnpm typecheck`, `pnpm lint`, `pnpm build` still pass (config excluded from build).

**Commit**

```
chore: set up Vitest test harness
```

---

## Commit 2 — Unit tests (pure logic)

**Time:** one day · **Complexity:** 3/5

**Covers** the R7/R8 unit Test Requirements + R6 health-shape helpers.

**Steps** — author `*.test.ts` colocated with each module:

1. **`src/lib/secret-keys.test.ts`** — `redact`: nested secret keys → `[REDACTED]`;
   non-secret preserved; input not mutated; depth cap; arrays.
2. **`src/lib/logger.test.ts`** — base logger: `debug` gated by env; level ordering;
   `child` merges bound + call fields; a record is valid JSON with `level/time/msg`
   (assert via a spied `console`).
3. **`src/server/db/result.test.ts`** — `ok/err/isOk/match/map` behaviour.
4. **`src/lib/flags.test.ts`** — `createFeatureFlagService` returns configured values;
   `defaultFlags` all off; `all()` not mutable; (type test: unknown key rejected).
5. **`src/config/env.test.ts`** — valid env parses; a missing/invalid required var
   throws with a descriptive message. `env.ts` evaluates at **import time**, so use
   **`vi.stubEnv(...)`** (auto-restores after each test — no pollution) + `vi.resetModules()`
   then `await import("./env")`:
   ```ts
   vi.stubEnv("DATABASE_URL", "postgresql://…")
   vi.resetModules()
   await import("./env")
   ```

**Verify**

- `pnpm test` green; `pnpm typecheck`, `pnpm lint` pass.

**Commit**

```
test: unit tests for logger, redaction, result, flags, env
```

---

## Commit 3 — Integration tests (server)

**Time:** half-day · **Complexity:** 3/5

**Covers** the R6 `/api/health` + R8 request-context Test Requirements.

**Steps**

1. **`src/server/observability/request-context.test.ts`** — `getRequestId()` returns
   the id inside `runWithRequestId`; `undefined` outside (no throw); nesting.
2. **`src/server/observability/logger.test.ts`** — server logger includes the active
   `requestId` (run inside `runWithRequestId`, assert on captured output).
3. **`src/app/api/health/route.test.ts`** — `vi.mock("@/server/db")` to force
   `checkDatabaseConnection` → `ok` then `err`; call `GET(new Request(...))`; assert
   `200` `{ status:"ok" }` and `503` `{ status:"degraded" }`, `no-store`, and **no DB
   error in the body**.

**Verify**

- `pnpm test` green (server-only shim lets these import).

**Commit**

```
test: integration tests for health route and request context
```

---

## Commit 4 — Component tests (jsdom)

**Time:** one day · **Complexity:** 4/5

**Covers** the R6 error/not-found rendering Test Requirements.

**Steps**

1. `pnpm add -D jsdom @testing-library/react @testing-library/dom @testing-library/user-event`.
2. **`src/app/error.test.tsx`** (`@vitest-environment jsdom`) — render `Error` inside a
   `NextIntlClientProvider` with **`locale` + a mock `messages` object that includes the
   keys `error.tsx` reads** (`error.title/description/tryAgain`) — otherwise it throws a
   missing-translation error. Assert the localized title renders and no `error.message`
   leaks. Use **`userEvent`** (not `fireEvent`) to click — simulates real browser
   interaction and catches a11y issues:
   ```ts
   await userEvent.click(screen.getByRole("button", { name: /try again/i }))
   expect(resetMock).toHaveBeenCalled()
   ```
3. **`src/app/not-found.test.tsx`** — `not-found.tsx` is an async Server Component using
   `getTranslations`; `vi.mock("next-intl/server")` to return a synchronous translator,
   `await NotFound()`, render the element, assert the localized copy + home link.

**Verify**

- `pnpm test` green (node + jsdom files coexist).

**Commit**

```
test: component tests for error and not-found pages
```

---

## Commit 5 — Playwright e2e smoke + CI

**Time:** one day · **Complexity:** 4/5

**Covers** the R6/R8 e2e Test Requirements + the deferred CI `test` step.

**Steps**

1. `pnpm add -D @playwright/test`; `pnpm exec playwright install --with-deps chromium`.
2. `playwright.config.ts` — `testDir: "tests/e2e"`; `webServer.command = "pnpm start"`
   on port 3000 with `reuseExistingServer: !process.env.CI`. (Build is a separate CI
   step — see step 5 — so a build failure surfaces directly, not as a server timeout.)
3. `tests/e2e/smoke.spec.ts`:
   - home route renders (app boots, title);
   - providers wired — `<html lang="en">` + dark-first `class="dark"` (defaults);
   - unknown route renders the custom **not-found** (404);
   - `GET /api/health` response carries an **`x-request-id`** header.
   - **Deferred:** interactive **theme toggle** / **locale switch** e2e — those controls
     only live on the dev-only `/dev` gallery (404 in the production build these run
     against). Moves to the feature that puts them on a real page (FT-020). Provider
     defaults are asserted instead (above).
4. Script `"e2e": "playwright test"`.
5. **CI** (`.github/workflows/ci.yml`): add `pnpm test` after build; add a separate
   job (or step): `pnpm build` → `pnpm exec playwright install --with-deps chromium` →
   `pnpm e2e` (build is its **own step** so a failure reports as a build error, not a
   Playwright "server didn't start" timeout). Replace the R9 placeholder comment.

**Verify**

- `pnpm test` and `pnpm e2e` pass locally; CI runs both and fails on error.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build` pass.

**Commit**

```
test: add Playwright e2e smoke suite and wire tests into CI
```

---

## Test Requirements

R9 **is** the harness — it authors the accumulated requirements rather than deferring
them. Backlog consumed here (from each R-doc):

- **R6:** health `200`/`503` (integration), error/not-found render (component), unknown
  route (e2e). _Interactive theme/locale e2e deferred to FT-020 (controls not on a
  prod page yet); provider defaults asserted in the smoke suite instead._
- **R7:** feature-flag service values, defaults off, type test (unit).
- **R8:** redaction (nested), levels, `child`, JSON format (unit); request-context +
  server-logger `requestId` (integration); `x-request-id` header (e2e).

Anything not automated here is explicitly listed in its R-doc and carried forward.

---

## Definition of Done for R9

- [x] `pnpm test` runs Vitest; `@/…` aliases + `server-only` shim resolve.
- [x] Unit tests: redaction, logger levels/child/format, `Result`, flags, env. _(23 tests)_
- [x] Integration tests: request-context, server-logger `requestId`, `/api/health`
      `200`/`503` (no DB error leaked).
- [x] Component tests: `error.tsx` (Try again + no leak), `not-found.tsx` localized.
- [x] `pnpm e2e` runs Playwright smoke (boots, provider defaults, not-found, health
      header). _Interactive theme/locale toggles deferred to FT-020 (dev-only in prod)._
- [x] CI runs `pnpm test` (verify job) + `pnpm e2e` (separate job) and fails on any
      error; placeholder removed.
- [x] Coverage reports via `pnpm test:cov` (V8, not gated).
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build` pass. _(34 unit +
      4 e2e green locally)_

> **FT-000 complete** once R9 lands — the platform boots, connects to Neon, has
> providers, route states, flags, logging, and a green test harness in CI, ready for
> FT-010 (Authentication).
