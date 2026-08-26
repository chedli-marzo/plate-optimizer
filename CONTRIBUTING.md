# Contributing

Conventions for working in this repository. Keep changes focused; one feature per
branch; merge via PR.

---

## Branch model

Three long-lived flow, feature branches off `develop`:

```
feature branch  →  develop  →  main
(work)             (integration)  (production)
```

- **`main`** — production. Protected. Only updated via PR from `develop`.
- **`develop`** — integration/staging. Protected. Feature branches merge here first.
- **feature branches** — all day-to-day work; branch off `develop`, PR back into it.

### Naming

```
<type>/<ft-id>-<short-slug>
```

- **type:** `feat` `fix` `chore` `refactor` `docs` `test`
- **ft-id:** the feature ID from `docs/features/main.md` (e.g. `ft-010`), or `adr`/none.
- **slug:** lowercase, kebab-case, no spaces.

Examples:

```
feat/ft-010-authentication
chore/ft-000-r2-tooling
fix/ft-040-dxf-arc-tessellation
docs/adr-011-email-templates
```

- Never commit feature work directly to `develop` or `main`.

### Branching per feature (two-level, from FT-050 onward)

Each feature gets **one long-running feature branch** off `develop`, and each
requirement (`R1`, `R2`, …) gets its **own branch off that feature branch**:

```
develop
  └── feat/ft-050-sheet-constraints            (feature branch, off develop)
        ├── feat/ft-050-r1-nesting-parameters-schema   (R branch, off the feature branch)
        ├── feat/ft-050-r2-...
        └── ...
```

- **Feature branch** — `feat/<ft-id>-<feature-slug>` (e.g. `feat/ft-050-sheet-constraints`),
  branched off `develop`. It accumulates the whole feature.
- **Requirement branches** — `feat/<ft-id>-r<n>-<slug>` (e.g.
  `feat/ft-050-r1-nesting-parameters-schema`), branched off the **feature branch**, not
  `develop`. Each requirement's plan doc records its exact branch name + commit message(s).
- **R → feature: direct local merge, no PR.** When a requirement is done (and the user
  has validated), it is merged **locally** into the feature branch. R granularity is
  preserved in the commit history, not as separate PRs.
- **Feature → `develop`: one PR.** When the whole feature is complete, a **single PR**
  goes from the feature branch into `develop` (title mirrors the feature, e.g.
  "FT-050 — Sheet & Cutting Constraints"). This is the only PR per feature.

> Historical note: FT-000–FT-040 used a flatter model — each requirement branched off
> `develop` and PR'd straight into it. The two-level model above supersedes that from
> FT-050 onward.

### Flow

```
feat/ft-050-r1-... → (local merge) → feat/ft-050-sheet-constraints
feat/ft-050-r2-... → (local merge) → feat/ft-050-sheet-constraints
                                     feat/ft-050-sheet-constraints → PR → develop → (CI) → deploy Dev
                                     develop → PR → main → (CI) → deploy Production
```

---

## Commits

[Conventional Commits](https://www.conventionalcommits.org/). Imperative subject,
≤ 50 chars, no trailing period. Body explains **why** when it isn't obvious.

```
<type>(<optional scope>): <subject>

<body — why, not what>

Co-Authored-By: ...
```

Types: `feat` `fix` `chore` `refactor` `docs` `test` `perf` `style` `ci`.

Examples:

```
feat(auth): add email verification flow
fix(nesting): preserve confirmed parts on re-parse
chore: pin Node and pnpm versions
```

- Keep commits small and self-contained; each should leave the repo working.
- Don't mix unrelated changes in one commit.

---

## Pull Requests

- **One PR per feature** (from FT-050 on): the feature branch → `develop`; release PRs
  target `main` (from `develop`). Requirement branches merge into the feature branch
  **locally** (no PR) — see Branch model.
- Title mirrors the branch intent (Conventional-Commit style).
- Description includes: what changed, why, and how it was verified.
- Link the feature file (`docs/features/NN-name.md`) and any ADR.
- **A PR is mergeable only when the [Definition of Done](docs/definition-of-done.md)
  is satisfied** and CI is green (typecheck, lint, format, build; tests once wired).
- Squash-merge to keep history linear and one-commit-per-feature.
- Delete the branch after merge.

## Branch protection

| Branch    | PR required | CI passing | Approvals       | Up-to-date | Direct push |
| --------- | ----------- | ---------- | --------------- | ---------- | ----------- |
| `main`    | ✅          | ✅         | ≥ 1             | ✅         | ❌          |
| `develop` | ✅          | ✅         | optional (solo) | —          | ❌          |

## CI vs CD

- **CI** (`.github/workflows/ci.yml`) — verifies code (`verify`, `e2e`) on PRs and
  pushes to `develop` and `main`. Does not deploy the app.
- **DB migrations** (`migrate` job, FT-040 · R1) — the **one** live action CI takes:
  on a **push to `main`** (a merged PR) it runs `pnpm db:deploy`
  (`prisma migrate deploy`) to apply pending migrations. Gated `needs: verify`,
  `if: main && push` (**never on PRs** — no unreviewed migration touches the DB), and
  behind the `production` GitHub Environment (holds `DIRECT_URL`; can require a
  reviewer). Idempotent + advisory-locked. **The merge to `main` is the apply
  approval** — this supersedes the old "never `db:deploy` without go-ahead" rule for
  merged migrations (the SQL is still PR-reviewed first). A **destructive** migration
  must not rely on this path — use expand→migrate→contract across two deploys.
- **CD** — **Vercel native** (ADR-011); no app-deploy workflows. Vercel auto-deploys
  `develop` → Preview and `main` → Production. Env vars are scoped per Vercel
  environment (Preview vs Production): separate `DATABASE_URL`, Stripe keys (test vs
  live), Brevo key, storage bucket, `BETTER_AUTH_*`, `NEXT_PUBLIC_APP_URL`.
  **Ordering note:** the `migrate` job and Vercel's deploy run independently; because
  our migrations are additive, applying schema before/around the app deploy is safe
  (old code ignores new tables/columns).

---

## Before pushing

Run locally (or rely on the pre-commit hook + CI):

```
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

---

## References

- `docs/README.md` — documentation map
- `docs/workflow.md` — how a feature goes from idea to merged code (4 phases)
- `docs/features/main.md` — feature IDs and order
- `docs/definition-of-done.md` — merge gate
- `docs/principles.md`, `docs/architecture.md` — how code should be structured
- `docs/adr/` — recorded decisions
</content>
