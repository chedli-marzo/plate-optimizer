# FT-000 · R8 — Logging

**Parent:** [00-foundation.md](00-foundation.md) → Requirement R8
**Depends on:** R6 (the `logger` seam in `src/lib/logger.ts`), R3 (env for
environment-aware formatting)
**Goal:** replace the R6 `logger` seam with real **structured logging** that supports
**secret redaction** and **request-ID correlation**, without changing any existing
caller (architecture §17).

> **Branch:** `chore/ft-000-r8-logging` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

---

## Design — dual logger across runtime boundaries

Next.js runs our code in **three** runtimes: browser (Client Components), **Edge**
(middleware), and **Node** (route handlers, Server Components/Actions). Pino needs
Node streams — it **cannot** be imported by `error.tsx`/`global-error.tsx` (browser)
or `middleware.ts` (Edge) without breaking the build. So logging is split by runtime,
behind **one shared interface**:

```text
Shared Logger interface (src/lib/logger-types.ts)
├── src/lib/logger.ts                    → CLIENT + EDGE + as base for server
│     custom, dependency-free, structured console; owns the ONE redactor
└── src/server/observability/logger.ts   → NODE only (server-only)
      wraps Pino (levels, serializers, perf, ecosystem) + request-id
```

**Rule:** client/edge code imports `@/lib/logger`; Node server code imports the
server logger. Both satisfy the same `Logger` type, so call sites are runtime-agnostic
and the R6 callers stay untouched.

### Why Pino on the server (and not a hand-rolled one)

Wrapping a mature logger (Pino) gives serializers, timestamps, performance, and a
transport ecosystem (pino-loki / pino-elasticsearch later) for free — instead of
owning ~30% of Pino forever. It is **server-only**, so the client/edge constraint is
unaffected.

### One redactor, not two (important)

Pino's native `redact` matches **explicit paths** with only shallow wildcards — it is
**not** the arbitrary-depth substring match we need, so using it would let a
deeply-nested secret leak on the server while the client caught it. Instead we keep a
**single** `redact()` (client-safe, in `lib`) and have the server Pino run it via
`formatters.log`. One source of truth, deep redaction, and still Pino for everything
else. Secret keys live in a shared client-safe constant.

### Formatting

- **Client/edge base logger:** structured records to `console` — pretty in dev, JSON
  in prod (via client-safe `isDevelopment` from `@/config/env.client`).
- **Server (Pino):** plain `pino()` → **stdout JSON** in prod (Vercel captures it).
  In dev, a **synchronous** pretty destination: `pino(pretty({ sync: true }))`.
  **No `transport` worker** — `transport: { target: "pino-pretty" }` uses worker
  threads (`thread-stream`) that break under Next's server bundling / serverless.

### Levels & context

- Levels: `debug | info | warn | error`; `debug` suppressed in production.
- `child(fields)` binds context onto every record — the mechanism the server logger
  uses to attach `requestId`.

### Request-ID correlation (server-only)

- `AsyncLocalStorage<{ requestId }>` in `src/server/observability/request-context.ts`
  (`runWithRequestId`, `getRequestId`). ALS is used (not `next/headers`) because the
  logger API is synchronous — ALS gives a sync `getRequestId()` in request scope.
- `src/proxy.ts` (**Next 16 renames `middleware.ts` → `proxy.ts`**, function
  `middleware` → `proxy`; runs on the Node.js runtime — **no `runtime` key allowed in
  its `config`**) assigns `x-request-id` when absent (`crypto.randomUUID()`), so the id
  spans the request and appears in responses.
- A `withRequestContext(handler)` wrapper reads `x-request-id` and runs the handler
  inside `runWithRequestId`; the server logger injects `requestId` via a Pino `mixin`.
  `/api/health` is the first consumer.

---

## Commit 1 — Shared interface + base logger (client/edge)

**Time:** one day · **Complexity:** 3/5

**Steps**

1. `src/lib/logger-types.ts` — the shared contract: `Level`, `LogFields`, and
   `interface Logger { debug/info/warn/error(...); child(fields): Logger }`. Keep the
   R6 `error/warn/info` signatures so existing callers are untouched.
2. `src/lib/secret-keys.ts` — client-safe `SECRET_KEYS` deny-list (`password`, `token`,
   `secret`, `apikey`, `authorization`, `cookie`, `connectionstring`, `databaseurl`,
   `DATABASE_URL`, `BETTER_AUTH_SECRET`) + `redact(value)` (recursive, case-insensitive
   substring, depth-capped, non-mutating → `[REDACTED]`).
3. Rewrite `src/lib/logger.ts` implementing `Logger`: structured record
   `{ level, time, msg, ...redact(fields) }`, pretty dev / JSON prod, `debug` gated,
   `child`. This is the client/edge logger and the base the server wraps. Output via
   `console` (allowed here by the existing `no-console` override).

**Verify**

- R6 callers still typecheck (`error.tsx`, `global-error.tsx`, `/api/health`).
- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass.

**Commit**

```
feat: shared logger interface + client/edge base logger with redaction
```

---

## Commit 2 — Server logger (Pino, server-only)

**Time:** one day · **Complexity:** 3/5

**Steps**

1. `pnpm add pino` and `pnpm add -D pino-pretty`. (Justification: mature, fast, native
   serializers + ecosystem; server-only, so no client/edge impact.)
2. `src/server/observability/logger.ts` (`import "server-only"`) implementing the same
   `Logger` interface over Pino:
   - `level` from environment; `formatters.log = (obj) => redact(obj)` (reuse the lib
     redactor — one redaction behaviour everywhere).
   - dev: `pino(pretty({ sync: true }))`; prod: `pino()` → stdout JSON. **No transport
     worker.**
   - `child(fields)` → wrap `pino.child(fields)`.
   - export the server `logger`.
3. Confirm Pino is never pulled into a client/edge bundle (base logger unchanged;
   `server-only` guards it).

**Verify**

- Server code can import `@/server/observability/logger`; client build stays green
  (no `pino` in the client bundle).
- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass.

**Commit**

```
feat: add Pino-backed server logger (server-only)
```

---

## Commit 3 — Request-ID correlation

**Time:** one day · **Complexity:** 4/5

**Steps**

1. `src/server/observability/request-context.ts` (`server-only`):
   `AsyncLocalStorage<{ requestId: string }>`, `runWithRequestId(id, fn)`,
   `getRequestId(): string | undefined`.
2. Server logger: add a Pino `mixin` (or `child`) that injects `getRequestId()` on each
   record.
3. `src/proxy.ts` (Next 16 `proxy`, Node runtime) — set `x-request-id`
   (`crypto.randomUUID()` if missing) on request + response; `config.matcher` excludes
   Next internals + static assets; **no `runtime` key** (proxy is always Node).
4. `withRequestContext(handler)` — reads `x-request-id`, runs handler inside
   `runWithRequestId`. Apply to `/api/health`; its logs now carry `requestId`.

**Verify**

- `/api/health` logs include a `requestId` equal to the response `x-request-id`.
- Client bundle has no `node:async_hooks`/`pino` (build green).
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build` pass.

**Commit**

```
feat: add request-id correlation for server logs
```

---

## Test Requirements

The following automated tests must exist once **R9 (Testing Harness)** is
implemented. R8 ships the code; tests are authored in R9.

### Unit

- **Redaction (the shared `redact`):** secret-keyed fields (`password`, `token`,
  `secret`, `authorization`, `DATABASE_URL`, …) become `[REDACTED]`, including
  **nested**; non-secret fields preserved; input not mutated. (One test covers both
  loggers since they share the redactor.)
- **Levels:** `debug` suppressed when not development; ordering respected.
- **`child`:** bound fields appear on every record and merge with call-site fields.
- **Base format:** production output is valid single-line JSON with `level/time/msg`.

### Integration (Vitest)

- `getRequestId()` returns the id set by `runWithRequestId`; `undefined` outside a
  context (no throw).
- The server logger includes the active `requestId`.

### E2E (Playwright — smoke)

- A response from `/api/health` carries an `x-request-id` header.

---

## Definition of Done for R8

- [ ] Shared `Logger` interface; both loggers implement it; R6 callers unchanged.
- [ ] **Client/edge** base logger in `src/lib/logger.ts` — structured, level-filtered,
      environment-aware, **dependency-free** (browser + Edge safe).
- [ ] **Server** logger wraps **Pino** in `src/server/observability/logger.ts`
      (`server-only`); dev uses the **sync** pretty destination (no transport worker);
      prod emits stdout JSON.
- [ ] **One** `redact()` used by both (Pino via `formatters.log`); secrets never
      logged, including nested.
- [ ] Server-only request context (`AsyncLocalStorage`) + `x-request-id` proxy
      (`src/proxy.ts`); server logs carry a `requestId` correlated with the response
      header.
- [ ] No `pino` / `node:async_hooks` in any client or Edge bundle (build green).
- [ ] Logging routes through the two logger modules only (`no-console` enforced).
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build` pass.

> **Next:** R9 — Testing harness (Vitest + Playwright), which authors the tests listed
> in every R-doc's **Test Requirements**.
