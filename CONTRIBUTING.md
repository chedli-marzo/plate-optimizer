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

- Branch off `develop`; never commit feature work directly to `develop` or `main`.
- Large features may split per requirement into their own branches, each PR'd into
  `develop` (e.g. `chore/ft-000-r1-scaffold`, `chore/ft-000-r2-tooling`).

### Flow

```
feat/ft-040-dxf-parser → PR → develop → (CI) → merge → deploy Dev
                         develop → PR → main → (CI) → merge → deploy Production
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

- Feature PRs target `develop`; release PRs target `main` (from `develop`).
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
  live), Resend key, storage bucket, `BETTER_AUTH_*`, `NEXT_PUBLIC_APP_URL`.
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

- `docs/features/main.md` — feature IDs and order
- `docs/definition-of-done.md` — merge gate
- `docs/principles.md`, `docs/architecture.md` — how code should be structured
- `docs/adr/` — recorded decisions
</content>
