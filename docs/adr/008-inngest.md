# ADR-008: Inngest as the background job runner

- **Status:** Accepted
- **Date:** 2026-06-30
- **Deciders:** Engineering

## Context

Heavy work — large DXF parsing, polygon nesting, PDF generation, email delivery —
must run as background jobs behind a service interface (principles §9, architecture
§18, risks R2/R7). The MVP runs these synchronously but needs a clear migration path
before GA. Tracked as decision D4 in `DECISIONS-PENDING.md`.

## Decision

Adopt **Inngest** as the background job runner. The MVP keeps execution synchronous
behind the job interface; CPU-intensive and long-running operations migrate to
Inngest workflows before GA.

## Options Considered

### Option A — Inngest (chosen)

- Pros: Event-driven model fits the application's workflows; strong Next.js +
  TypeScript integration; excellent local dev (event replay, debugging, retries);
  durable execution for long tasks; lets the MVP stay synchronous with a clear
  migration path.
- Cons: Another service to operate; event-driven model is a learning curve.

### Option B — Trigger.dev

- Pros: Durable long-running tasks; good DX; TypeScript-first.
- Cons: Less natural fit for the event/fan-out shape we expect for AI + notification
  workflows.

## Consequences

- The MVP executes parsing, nesting, and report generation synchronously.
- Before GA, CPU-intensive and long-running operations migrate to Inngest workflows
  — no API/UI change because the work already sits behind the job interface.
- Future AI services and notifications are implemented as event-driven background
  functions.

## References

- `DECISIONS-PENDING.md` D4
- `docs/principles.md` §9, `docs/architecture.md` §18
- `docs/features/main.md` FT-060
</content>
