# ADR-013: Dual-runtime logging (custom client/edge logger + Pino on the server)

- **Status:** Accepted
- **Date:** 2026-07-01
- **Deciders:** Engineering (project owner + AI engineer)

## Context

FT-000 · R6 introduced a `logger` seam in `src/lib/logger.ts` (`error/warn/info` over
`console`) so platform code had a stable logging call site. R8 must make it real:
**structured** output, **secret redaction** (never log secrets — architecture §17),
and **request-ID correlation**.

The complication is Next.js runtimes. Our code runs in three places:

- **Browser** — Client Components (`error.tsx`, `global-error.tsx`) import the logger.
- **Proxy** — `src/proxy.ts` (Next 16's renamed `middleware`, Node runtime) generates
  the request-id.
- **Node** — route handlers, Server Components/Actions.

A mature Node logger (Pino) gives levels, serializers, performance, and a transport
ecosystem for free, but relies on Node streams — importing it from a Client Component
or Edge middleware is a **fatal build error**. So we cannot simply "use Pino in
`lib/logger.ts`".

## Decision

Adopt a **dual logger behind one shared `Logger` interface**:

- `src/lib/logger.ts` — a **dependency-free, client-/edge-safe** structured logger
  (levels, environment-aware format, `child`). Used by the browser, Edge middleware,
  and as the base concept on the server. It **owns the single `redact()`** and the
  shared `SECRET_KEYS` deny-list.
- `src/server/observability/logger.ts` — **server-only**, wraps **Pino** (levels,
  serializers, perf, ecosystem) and adds **request-ID correlation** via
  `AsyncLocalStorage`.

Rule: client/edge imports `@/lib/logger`; Node server imports the server logger. Both
satisfy the same interface, so call sites are runtime-agnostic and R6 callers are
untouched.

Two deliberate refinements over a naive "just wrap Pino everywhere":

1. **One redactor, not two.** Pino's native `redact` matches explicit paths with only
   shallow wildcards — not the arbitrary-depth substring match we require, which would
   let a deeply-nested secret leak on the server. The server Pino therefore runs the
   **same** `redact()` via `formatters.log`. Single redaction behaviour everywhere.
2. **No Pino transport worker.** `transport: { target: "pino-pretty" }` uses worker
   threads (`thread-stream`) that break under Next's server bundling / serverless.
   Dev uses the **synchronous** destination `pino(pretty({ sync: true }))`; prod is
   plain `pino()` → stdout JSON (captured by the platform).

## Options Considered

### Option A — Single custom logger everywhere (no dependency)

- Pros: one implementation; no dependency; trivially client/edge safe.
- Cons: we own levels/format/serializers/redaction/transports forever; no ecosystem
  for later log shipping.

### Option B — Pino everywhere

- Pros: one library, full features.
- Cons: **impossible** — breaks Client Components and Edge middleware (Node streams).

### Option C — Dual logger: custom client/edge + Pino server (chosen)

- Pros: correct across all three runtimes; Pino's ecosystem/perf on the server;
  client/edge stays tiny and safe; shared interface keeps callers agnostic.
- Cons: two implementations to keep interface-compatible; a server dependency.
  Mitigated by the shared `Logger` interface and the single shared `redact()`.

## Consequences

- **Easier:** structured server logs with correlation; future transports (pino-loki,
  pino-elasticsearch) without touching call sites; secrets redacted uniformly.
- **Harder / accepted:** two logger modules must stay interface-compatible; `pino`
  (prod) + `pino-pretty` (dev) added as the first runtime logging dependency
  (justified: maturity, native serializers, ecosystem, performance; server-only).
- **Boundaries:** `pino` and `node:async_hooks` must never enter a client or Edge
  bundle — guarded by `server-only` and verified by the production build.

## References

- `docs/features/00-fondation/R8-logging.md`
- `docs/features/00-fondation/R6-platform-routes-states.md` (the logger seam)
- `docs/architecture-design.md` §17 (logging), ADR-012 (server layer)
