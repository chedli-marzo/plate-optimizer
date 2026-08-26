# Plate Optimizer

Automated sheet nesting for steel fabrication. Upload DXF drawings, review and confirm the
detected parts, and get an optimized cutting layout with material utilization, waste,
weight and cost — plus a printable PDF report.

**Status:** MVP. See [`docs/features/features.md`](docs/features/features.md) for what is
implemented and what is planned.

---

## Quickstart

Requires **Node 22** (`.nvmrc`) and **pnpm 10** (`packageManager` in `package.json`).

```bash
pnpm install                 # postinstall runs `prisma generate`
cp .env.example .env         # fill in the required values (see below)
pnpm db:migrate              # apply migrations
pnpm dev                     # http://localhost:3000
```

Required to boot: `DATABASE_URL`, `DIRECT_URL`, `NEXT_PUBLIC_APP_URL`,
`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `BREVO_API_KEY`, `EMAIL_FROM`.
Storage defaults to `STORAGE_DRIVER=fs`, so no cloud credentials are needed locally.
Every variable is documented in [`.env.example`](.env.example) and validated at boot by
`src/config/env.ts`.

> `DATABASE_URL` (pooled) and `DIRECT_URL` (unpooled) must point at the **same** database,
> or migrations land in one database while the app reads another —
> see [`docs/gotchas.md`](docs/gotchas.md) G-002.

## Commands

| Command                                                       | Purpose                                         |
| ------------------------------------------------------------- | ----------------------------------------------- |
| `pnpm dev`                                                    | Development server                              |
| `pnpm build` / `pnpm start`                                   | Production build / serve                        |
| `pnpm typecheck`                                              | `tsc --noEmit` (strict)                         |
| `pnpm lint`                                                   | ESLint, including layer-boundary rules          |
| `pnpm format` / `pnpm format:check`                           | Prettier                                        |
| `pnpm test` / `pnpm test:watch` / `pnpm test:cov`             | Vitest                                          |
| `pnpm e2e`                                                    | Playwright (`tests/e2e/`)                       |
| `pnpm bench:nesting`                                          | Nesting benchmark — the gate for packer changes |
| `pnpm db:migrate` / `db:deploy` / `db:studio` / `db:generate` | Prisma                                          |

Before pushing: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.
A pre-commit hook already runs `lint-staged` + `typecheck`.

## Repository structure

```text
src/
├── app/        # routing only: pages, route handlers, Server Actions
├── modules/    # business domains (vertical slices)
├── server/     # infrastructure: db, auth, storage, dxf, email, observability, di.ts
├── shared/     # reusable, business-logic-free UI + utils
├── config/     # validated environment
├── lib/        # framework-level helpers (auth client, flags, logger)
└── i18n/       # next-intl setup
prisma/schema/  # Prisma schema, split by domain
tests/e2e/      # Playwright specs
docs/           # documentation — start at docs/README.md
```

Eight modules: `auth`, `billing`, `nesting`, `parts`, `preferences`, `projects`,
`reports`, `uploads`. Each has a reference doc in [`docs/modules/`](docs/modules/).

## Stack

Next.js 16 (App Router, React Server Components) · TypeScript strict · Prisma 7 +
PostgreSQL (Neon) · Better Auth · Stripe · Tailwind v4 + shadcn/ui · next-intl (EN/FR) ·
S3-compatible storage (local `fs` by default) · Brevo email · Vitest + Playwright ·
Vercel. Rationale per choice: [`docs/adr/`](docs/adr/) and
[`docs/tech-stack.md`](docs/tech-stack.md).

## Documentation

| I want to…                  | Read                                                       |
| --------------------------- | ---------------------------------------------------------- |
| Join the project            | [`docs/onboarding.md`](docs/onboarding.md)                 |
| Find any document           | [`docs/README.md`](docs/README.md)                         |
| Understand the architecture | [`docs/architecture.md`](docs/architecture.md)             |
| Understand one module       | [`docs/modules/`](docs/modules/)                           |
| Build a feature             | [`docs/workflow.md`](docs/workflow.md)                     |
| Branch, commit, open a PR   | [`CONTRIBUTING.md`](CONTRIBUTING.md)                       |
| Know when it is done        | [`docs/definition-of-done.md`](docs/definition-of-done.md) |

AI agents: start at [`CLAUDE.md`](CLAUDE.md).
