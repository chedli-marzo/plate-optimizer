# Contributing

Conventions for working in this repository. Keep changes focused; one feature per
branch; merge via PR.

---

## Branches

```
<type>/<ft-id>-<short-slug>
```

- **type:** `feat` `fix` `chore` `refactor` `docs` `test`
- **ft-id:** the feature ID from `docs/features/main.md` (e.g. `ft-010`), or `adr`/none
  for non-feature work.
- **slug:** lowercase, kebab-case, no spaces.

Examples:

```
feat/ft-000-foundation
feat/ft-010-authentication
chore/ft-000-tooling-ci
fix/ft-040-dxf-arc-tessellation
docs/adr-011-email-templates
```

- Branch off `main`; never commit feature work directly to `main`.
- Large features may split per requirement and merge into a feature integration
  branch: `feat/ft-000-r1-scaffold` → `feat/ft-000-foundation` → `main`.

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

- One PR per feature/branch; target `main`.
- Title mirrors the branch intent (Conventional-Commit style).
- Description includes: what changed, why, and how it was verified.
- Link the feature file (`docs/features/NN-name.md`) and any ADR.
- **A PR is mergeable only when the [Definition of Done](docs/definition-of-done.md)
  is satisfied** and CI is green (typecheck, lint, test, build).
- Squash-merge to keep `main` history linear and one-commit-per-feature.
- Delete the branch after merge.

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
