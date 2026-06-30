# FT-000 · R2 — Tooling & Quality Gates

**Parent:** [00-foundation.md](00-foundation.md) → Requirement R2
**Depends on:** R1 (scaffold + structure)
**Goal:** automated formatting, a pre-commit gate, hardened ignores, and a CI
pipeline that blocks merges on typecheck/lint/build failures.

> **Branch:** `chore/ft-000-r2-tooling`
> (off `main`; per `CONTRIBUTING.md` — `<type>/<ft-id>-<slug>`.)

> Each section is **one commit** — self-contained, leaves the repo working. Run the
> steps, verify, commit with the given message (+ `Co-Authored-By` trailer).

---

## Commit 1 — Prettier

**Steps**

1. Install Prettier and the ESLint-compat config (prevents rule conflicts):
   ```bash
   pnpm add -D prettier eslint-config-prettier
   ```
2. Add `.prettierrc.json` (minimal; let defaults stand where sensible):
   ```jsonc
   {
     "semi": false,
     "singleQuote": false,
     "trailingComma": "all",
     "printWidth": 100,
   }
   ```
3. Add `.prettierignore` (build output, lockfile, generated):
   ```text
   .next
   node_modules
   pnpm-lock.yaml
   next-env.d.ts
   ```
4. Ensure Prettier runs last in ESLint by appending `eslint-config-prettier` in
   `eslint.config.mjs`.
5. Add scripts to `package.json`:
   ```jsonc
   "format": "prettier --write .",
   "format:check": "prettier --check ."
   ```
6. Format the repo once:
   ```bash
   pnpm format
   ```

**Verify**

- `pnpm format:check` passes.
- `pnpm lint` and `pnpm typecheck` still pass (no rule conflicts).

**Commit**

```
chore: add Prettier and format the codebase
```

---

## Commit 2 — Husky + lint-staged pre-commit hook

**Steps**

1. Install:
   ```bash
   pnpm add -D husky lint-staged
   pnpm exec husky init
   ```
2. Configure `lint-staged` in `package.json` — format + lint staged files only:
   ```jsonc
   "lint-staged": {
     "*.{ts,tsx}": ["prettier --write", "eslint --fix"],
     "*.{json,md,css}": ["prettier --write"]
   }
   ```
3. Replace `.husky/pre-commit` contents with:
   ```sh
   pnpm lint-staged
   pnpm typecheck
   ```
   (Format + lint staged files, then a full typecheck — types are cross-file, so a
   staged-only check is insufficient.)

**Verify**

- A commit with a deliberate type error / lint error is **blocked**.
- A clean commit passes through the hook.

**Commit**

```
chore: add Husky + lint-staged pre-commit gate
```

---

## Commit 3 — Harden .gitignore

**Steps**

1. Confirm the scaffold `.gitignore` already covers `node_modules`, `.next`,
   `.env*`, `.vercel`. Append anything missing:
   ```text
   # test / coverage
   /coverage

   # os / editor
   .DS_Store
   ```
2. If `.DS_Store` was ever committed, untrack it:
   ```bash
   git rm --cached -r --ignore-unmatch '**/.DS_Store'
   ```

**Verify**

- `git status` shows no `.DS_Store`, `coverage/`, or env files as tracked/untracked
  noise.

**Commit**

```
chore: harden .gitignore (coverage, .DS_Store)
```

---

## Commit 4 — CI pipeline

**Steps**

1. Add `.github/workflows/ci.yml` running on push + PR to `main`:
   ```yaml
   name: CI
   on:
     push:
       branches: [main]
     pull_request:
       branches: [main]
   jobs:
     verify:
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v4
         - uses: pnpm/action-setup@v4
           with: { version: 10 }
         - uses: actions/setup-node@v4
           with:
             node-version-file: .nvmrc
             cache: pnpm
         - run: pnpm install --frozen-lockfile
         - run: pnpm typecheck
         - run: pnpm lint
         - run: pnpm format:check
         - run: pnpm build
   ```
2. **Note:** the `test` step is intentionally absent until **R9** wires Vitest /
   Playwright. Add `- run: pnpm test` to this workflow as part of R9.
3. (Optional, after first green run) enable branch protection on `main` requiring
   the `verify` job — a repo setting, not code.

**Verify**

- Workflow runs on the R2 PR and passes (typecheck, lint, format, build).

**Commit**

```
ci: add typecheck/lint/format/build pipeline
```

---

## Definition of Done for R2

- [ ] `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm build` all pass.
- [ ] Pre-commit hook blocks a broken commit; passes a clean one.
- [ ] `.gitignore` covers env, build output, coverage, OS files; no noise tracked.
- [ ] CI runs on PR to `main` and fails the job on any error.
- [ ] CI `test` step documented as deferred to R9 (not silently missing).

> **Next:** R3 — Environment validation (`config/env.ts` with Zod, `.env.example`).
> CI gains its `test` step in R9.
> </content>
