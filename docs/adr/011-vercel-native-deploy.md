# ADR-011: Vercel-native deployments (CI verifies, Vercel deploys)

- **Status:** Accepted
- **Date:** 2026-06-30
- **Deciders:** Engineering

## Context

The project uses GitHub for source, GitHub Actions for CI, and Vercel for hosting
(tech-stack, locked). We adopt a GitFlow branch model (`feature → develop → main`,
see `CONTRIBUTING.md`) and need a deployment strategy for two environments
(Preview/Development and Production). The question: deploy via explicit GitHub
Actions workflows, or via Vercel's native Git integration?

## Decision

**Vercel native deployments.** GitHub Actions CI only verifies code quality; it does
**not** deploy. Vercel's Git integration handles all deploys:

```
develop → Vercel Preview        main → Vercel Production
```

No `deploy-*.yml` workflow files. Production Branch is set to `main`; every other
branch deploys as a Preview automatically. Environment variables are configured per
environment in the Vercel dashboard.

## Options Considered

### Option A — Vercel native (chosen)

- Pros: Zero deploy YAML to maintain; Preview-per-branch and Production-on-main are
  built in; environment separation handled in the dashboard; least moving parts; this
  is exactly what Vercel is designed to do.
- Cons: Deploy logic lives in a dashboard, not in the repo; advanced release
  orchestration isn't expressible.

### Option B — Explicit GitHub Actions deploy workflows

- Pros: Deploy steps live in version control; supports custom orchestration.
- Cons: More to build and maintain; duplicates what Vercel already does; unnecessary
  for the MVP.

## Consequences

- CI (`ci.yml`) runs typecheck, lint, format, build (tests once wired in R9) on PRs
  and pushes to `develop` and `main`. CI failure blocks merge; CI never deploys.
- Vercel deploys `develop` → Preview, `main` → Production.
- Secrets/env vars are scoped per Vercel environment (Preview vs Production):
  `DATABASE_URL` (Neon dev vs prod), `STRIPE_SECRET_KEY` (test vs live),
  `RESEND_API_KEY`, `R2_BUCKET`, `BETTER_AUTH_*`, `NEXT_PUBLIC_APP_URL`.
- **Revisit only if** a need appears that Vercel's integration can't cover:
  pre-deploy DB migrations, blue/green, multi-region, multi-service (e.g. a separate
  Python AI worker), or custom approval gates. None apply to the MVP.

## References

- `docs/features/00-fondation/R2-tooling-quality-gates.md`
- `CONTRIBUTING.md` (branch model, CI vs CD)
- `docs/tech-stack.md` (Deployment: Vercel)
</content>
