# Onboarding

A practical path for an engineer joining the project. The codebase was built by one
engineer and is unusually consistent: learn one vertical slice and the rest reads the
same way.

---

## 1. What to read first

In order, about 90 minutes:

1. [`../README.md`](../README.md) — what the product is, how to run it.
2. [`features/features.md`](features/features.md) — what is implemented and what is not.
3. [`architecture.md`](architecture.md) — layers, modules, request flow, domain model.
4. [`modules/projects.md`](modules/projects.md) — the reference module, then skim
   [`modules/`](modules/) for the others.
5. [`workflow.md`](workflow.md) — how features are developed here.
6. Skim [`principles.md`](principles.md), [`coding-standards.md`](coding-standards.md),
   [`definition-of-done.md`](definition-of-done.md), [`gotchas.md`](gotchas.md).

[`PRD.md`](PRD.md) explains the product intent; read it for _why_, not for _what exists_.

## 2. Environment and setup

Prerequisites: **Node 22** (`.nvmrc`), **pnpm 10** (`packageManager` in `package.json`).

```bash
nvm use          # or any Node 22
corepack enable  # provides the pinned pnpm
pnpm install     # postinstall runs `prisma generate`
cp .env.example .env
```

Fill `.env`. Every variable is documented inline in [`../.env.example`](../.env.example)
and validated at boot by `src/config/env.ts` — the app refuses to start on an invalid
configuration.

Required for local development:

| Variable                      | Notes                                                             |
| ----------------------------- | ----------------------------------------------------------------- |
| `DATABASE_URL`                | Pooled connection string, used at runtime                         |
| `DIRECT_URL`                  | Unpooled connection string, used by the Prisma CLI for migrations |
| `NEXT_PUBLIC_APP_URL`         | `http://localhost:3000`                                           |
| `BETTER_AUTH_SECRET`          | Generate: `openssl rand -base64 32`                               |
| `BETTER_AUTH_URL`             | `http://localhost:3000`                                           |
| `BREVO_API_KEY`, `EMAIL_FROM` | Transactional email (verification, password reset)                |

Optional locally: `STORAGE_DRIVER` defaults to `fs` (files under `LOCAL_STORAGE_DIR`), so
**no cloud storage credentials are needed**. Stripe variables have placeholder defaults
that let dev, test and CI boot; a production build refuses to start on them.

> `DATABASE_URL` and `DIRECT_URL` must point at the **same** database. See
> [`gotchas.md`](gotchas.md) G-002 — this has already cost a debugging session once.

_TODO: confirm who provisions access to Neon, Vercel, Cloudflare R2, Stripe and Brevo._

## 3. Run the application

```bash
pnpm db:migrate   # apply migrations to your database
pnpm dev          # http://localhost:3000
```

A good first walkthrough — it touches every module:

1. Register at `/register` and verify the email (sent through Brevo; if nothing arrives,
   check `BREVO_API_KEY` and that `EMAIL_FROM` is a verified sender).
2. Create a project.
3. Upload a DXF — fixtures live in `src/modules/parts/__fixtures__/`.
4. Parse the file, review the detected parts, confirm one with quantity/material/thickness.
5. Set the sheet parameters, run **Nest**, open the sheet layout.
6. Open the PDF report (Pro-gated — see `modules/billing.md` for how plans are enforced).

## 4. Tests, lint, build

```bash
pnpm typecheck    # tsc --noEmit, strict
pnpm lint         # ESLint incl. layer boundaries (eslint-plugin-boundaries)
pnpm format:check # Prettier
pnpm test         # Vitest — unit + integration, co-located with source
pnpm test:watch   # Vitest watch mode
pnpm test:cov     # coverage
pnpm e2e          # Playwright, specs in tests/e2e/ (builds and serves the app)
pnpm bench:nesting # nesting benchmark — required for packing changes
```

Full gate before pushing:
`pnpm typecheck && pnpm lint && pnpm test && pnpm build`

A pre-commit hook (husky + lint-staged) formats and lints staged files and runs
`typecheck`. CI (`.github/workflows/ci.yml`) runs typecheck, lint, format check, tests,
build, and the Playwright suite on pull requests to `develop` and `main`.

Test layers are declared by filename: `*.test.ts(x)` unit · `*.integration.test.ts`
integration · `*.spec.ts` E2E in `tests/e2e/`
([`coding-standards.md`](coding-standards.md) § Test file naming).

## 5. Database and migrations

The Prisma schema is **split by domain** under `prisma/schema/` (`auth`, `project`,
`uploaded-file`, `parts`, `nesting`, `billing`). `prisma.config.ts` points the CLI at that
folder and connects with `DIRECT_URL`.

```bash
pnpm db:migrate   # create + apply a migration locally (prisma migrate dev)
pnpm db:generate  # regenerate the client (also runs on install)
pnpm db:studio    # browse data
pnpm db:deploy    # apply pending migrations (what CI runs on main)
```

Rules:

- Edit the schema file for the domain you are changing, then `pnpm db:migrate`.
- Migrations must be **additive within a single deploy**; a destructive change is split
  expand → migrate → contract across two deploys.
- CI applies migrations automatically on a push to `main` (the merge is the approval).
  Never run `db:deploy` against production by hand.
- Repositories are the only code that touches Prisma.

## 6. Repository structure

```text
src/
├── app/        # routing only: pages, route handlers, Server Actions
│   ├── (auth)/ (dashboard)/ (marketing)/   # route groups
│   └── api/                                # REST handlers
├── modules/    # business domains — auth, billing, nesting, parts,
│               #   preferences, projects, reports, uploads
├── server/     # infrastructure: db/ auth/ storage/ dxf/ email/ observability/ di.ts
├── shared/     # reusable, business-logic-free: ui components, geometry, reporting
├── config/     # env.ts (server) + env.client.ts — validated at boot
├── lib/        # auth-client, flags, logger, utils
└── i18n/       # next-intl request config
prisma/schema/  # schema split by domain
messages/       # en.json, fr.json
tests/e2e/      # Playwright specs
docs/           # this documentation
```

The five ideas that explain most of the code:

1. **Ports, not imports.** A module never imports another module; it declares a small
   local interface and `src/server/di.ts` supplies the real service.
2. **`Result<T, E>`, not exceptions.** Services return typed errors.
3. **Missing == foreign.** A foreign resource returns `NOT_FOUND`, never 403.
4. **Curried repositories.** `create(db)(input)` — the same function runs against the
   Prisma singleton or a transaction client.
5. **Purity where it matters.** Geometry, packing and metrics have no I/O, env, clock or
   RNG, which is why nesting results are reproducible and benchmarkable.

Trace one slice end to end to see all five:
`domain/project-status.ts` → `repositories/project.repository.ts` →
`services/project.service.ts` → `src/server/di.ts` →
`src/app/(dashboard)/dashboard/projects/actions.ts`.

## 7. How features are developed

Four phases, documented in [`workflow.md`](workflow.md): requirements → user stories →
implementation plan → implementation. Each feature gets an ID (`FT-NNN`) and a folder
under `docs/features/`, containing the specification and one plan document per
requirement (`R1…Rn`). The plan is written and reviewed **before** any code.

Branching, commits and PRs are described in [`../CONTRIBUTING.md`](../CONTRIBUTING.md):
a feature branch off `develop`, one `R` branch per requirement merged locally, and a
single PR per feature. A PR merges only when
[`definition-of-done.md`](definition-of-done.md) is satisfied and CI is green.

## 8. How to start contributing

1. Pick a small, well-scoped item from the "Not implemented" table in
   [`features/features.md`](features/features.md).
2. Read the relevant module doc in [`modules/`](modules/) first.
3. Follow [`workflow.md`](workflow.md) — write the plan, get it reviewed, then implement.
4. Run the full gate, tick the Definition of Done, open one PR into `develop`.

Good first contributions: add a [`gotchas.md`](gotchas.md) entry for anything that
blocked you, resolve a `TODO` in these documents, or add a missing test.

_TODO: confirm where questions should be raised (GitHub issues, discussions, or direct
contact)._
