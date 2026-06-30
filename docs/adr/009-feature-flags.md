# ADR-009: Typed, config-driven feature flags

- **Status:** Accepted
- **Date:** 2026-06-30
- **Deciders:** Engineering

## Context

Foundation (FT-000) needs a feature-flag layer so experimental capabilities
(Accurate Nesting, future AI PDF parsing, DXF export) can ship dark and be revealed
deliberately. Tracked as decision D5 in `DECISIONS-PENDING.md`. The question was
whether the MVP needs a hosted flags provider or a simpler in-repo approach.

## Decision

Use **typed, config-driven feature flags** defined in code, accessed through a
Feature Flag service abstraction. No hosted provider in the MVP.

## Options Considered

### Option A — Typed config-driven flags (chosen)

- Pros: No extra infrastructure or vendor; flags are type-safe, version-controlled,
  and reviewable in PRs; hides experimental features during development; the service
  abstraction allows migrating to a hosted provider later without touching business
  logic.
- Cons: Static per deployment; no user targeting, percentage rollouts, or
  experimentation.

### Option B — Hosted flags provider (e.g. Vercel Flags / LaunchDarkly)

- Pros: Runtime targeting, gradual rollouts, A/B experimentation, dashboards.
- Cons: Added infrastructure, vendor, and cost for capability the MVP does not need.

## Consequences

- Feature flags are static per deployment during the MVP.
- No user targeting, percentage rollouts, or experimentation support.
- If gradual rollout or customer segmentation becomes necessary, the implementation
  can be replaced by a hosted provider while preserving the existing service API.

## References

- `DECISIONS-PENDING.md` D5
- `docs/features/main.md` FT-000
</content>
