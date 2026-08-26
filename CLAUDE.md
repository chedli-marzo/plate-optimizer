# CLAUDE.md — AI agent instructions

Concise entry point for AI agents working in this repository. Detailed explanations live
in `docs/`; this file states the rules and where to look.

---

## 1. Project purpose

**Plate Optimizer** — a Next.js SaaS for automated sheet nesting in steel fabrication.
Users upload DXF drawings, confirm the detected parts, and receive an optimized cutting
layout with utilization, waste, weight and cost, plus a PDF report.

## 2. Source-of-truth hierarchy

When sources disagree, follow this order — higher wins:

1. **Code, Prisma schema, and tests** — the current behaviour of the system.
2. **`docs/adr/`** — explicit architectural decisions (a superseded ADR is not truth).
3. **`docs/features/features.md` + `docs/features/**`** — current product status and
   feature specifications.
4. **`docs/architecture.md`, `docs/modules/`, `docs/coding-standards.md`,
   `docs/principles.md`** — architecture and conventions.
5. **`docs/PRD.md`** — product intent; aspirational, not a description of the code.

`docs/architecture-design.md` and anything marked superseded are historical.

**If documentation contradicts the code, the documentation is wrong.** Fix the
documentation; do not change working code to match a document. Say what you changed.

## 3. Architectural constraints

Non-negotiable. `pnpm lint` enforces the layer rules via `eslint-plugin-boundaries`.

- `src/app/` is **routing only**: authenticate → validate (Zod) → call service → map
  result. No business logic, no Prisma.
- **Business logic lives in services.** Services return `Result<T, DomainError>` and never
  throw across their boundary. Services are `server-only`.
- **Prisma only inside `repositories/`.** Elsewhere `@/server/db` is a _type-only_ import.
  Repositories are curried on `Db` so they compose into a transaction.
- **A module never imports another module.** Cross-domain access is a locally declared
  structural port, satisfied in the composition root `src/server/di.ts`.
  Writing `import … from "@/modules/<other>"` inside a module is a defect.
- **Never import `@/server/di` inside a module.** Components receive Server Actions as
  props and declare the result type locally.
- Every external input is validated with **Zod**; validation messages are **i18n keys**.
- Each module owns one `map-*-error.ts` (`.status` for HTTP, `.key` for UI), kept total
  with `satisfies Record<Code, …>`.
- **Missing == foreign** → `NOT_FOUND`, never 403. Never leak existence.
- Server Components by default; `"use client"` only for real interactivity.
- No hardcoded user-facing strings (next-intl: `messages/en.json`, `messages/fr.json`).
- No hardcoded colors; dark mode must work.
- TypeScript strict. No `any`. Explicit return types on exported functions.

Details: `docs/architecture.md` · per-module reality: `docs/modules/<name>.md` ·
code style: `docs/coding-standards.md` · principles + precedence: `docs/principles.md`.

## 4. Inspect existing patterns before introducing new ones

Before writing code:

1. Read `docs/modules/<module>.md` for the module you are touching.
2. Find the nearest existing implementation and follow it. Every service, repository,
   validator, error map and component in this repository follows the same shape —
   `modules/projects` is the reference implementation.
3. Only introduce a new pattern, abstraction or dependency when no existing one fits, and
   say why in the plan before writing the code.

## 5. Never invent requirements or architecture

- Do not invent business rules, acceptance criteria, limits, prices or product decisions.
  If a requirement is unclear, **ask**.
- Do not invent architecture, folder structures, or APIs that do not exist. Verify against
  the source tree before describing it.
- Unknowns are recorded as `TODO` / "to confirm", not guessed.

## 6. The 4-step development workflow

Full detail, including who does what: `docs/workflow.md`.

| Step                   | Artifact                           | Agent's role                                                                                                                                                    |
| ---------------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Requirements        | `docs/features/NN-name/NN-name.md` | Ask clarifying questions first; draft the spec; name non-functional requirements; list open decisions                                                           |
| 2. User stories        | Same file                          | `As a … I want … so that …` + Given/When/Then acceptance criteria + edge cases                                                                                  |
| 3. Implementation plan | `R1…Rn.md` in the same folder      | Inspect the existing architecture, name affected modules, define the technical approach, risks, tests, and migration/versioning needs. **No code in this step** |
| 4. Implementation      | Code + tests + doc updates         | Implement incrementally, one commit per plan section; verify against the acceptance criteria                                                                    |

Do not skip step 3 — the design is reviewed before code exists.

## 7. Testing and verification

- Test naming: `*.test.ts(x)` unit · `*.integration.test.ts` integration · `*.spec.ts`
  Playwright E2E in `tests/e2e/` (`docs/coding-standards.md` § Test file naming).
- Cover services, validators and pure logic with unit tests; critical flows with E2E.
- Before declaring work done, run and report the real output of:
  `pnpm typecheck && pnpm lint && pnpm test && pnpm build`.
- Nesting-engine changes must also pass `pnpm bench:nesting`. A change to packing output
  requires bumping `ALGORITHM_VERSION`; a change to stored JSON shape requires bumping
  `SNAPSHOT_VERSION`.
- Never weaken or delete a test to make a build pass. Never claim a check passed without
  running it.

## 8. Documentation expectations

- Update the documentation your change invalidates, in the same change: the module doc
  (`docs/modules/`), the feature spec, `docs/features/features.md`, and an ADR if a
  decision was made.
- A new architectural decision → a new ADR (`docs/adr/000-template.md`). Superseding an
  ADR means writing a new one and linking both ways, never editing history.
- Anything that cost more than ~15 minutes to debug → an entry in `docs/gotchas.md`.
- Keep documents factual. No customer, revenue or production claims.

## 9. Git and commits

- **Never commit or push automatically.** The engineer reviews, then commits.
- Conventional Commits, imperative, ≤ 50-char subject, **single line** unless a body is
  requested.
- Branching is two-level: a feature branch off `develop`, one `R` branch per requirement
  off the feature branch (merged locally, no PR), then **one PR per feature** into
  `develop`. See `CONTRIBUTING.md`.
- Keep changes focused; never mix unrelated work.
- Migrations are additive within a deploy (expand → migrate → contract for destructive
  changes). CI applies them on merge to `main`.

## 10. Known traps

Read `docs/gotchas.md` before debugging infrastructure. Frequent ones:

- `DATABASE_URL` (pooled) and `DIRECT_URL` (unpooled) must point at the same database.
- Next 16 renamed `middleware.ts` → `proxy.ts`; it makes no auth decision.
- Importing a module barrel that re-exports a `server-only` service from a Client
  Component breaks the build — import the leaf file instead (`@/modules/nesting`,
  `@/modules/billing`).
