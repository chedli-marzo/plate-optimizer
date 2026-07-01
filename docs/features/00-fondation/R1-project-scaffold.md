# FT-000 · R1 — Project Scaffold & Structure

**Parent:** [00-foundation.md](00-foundation.md) → Requirement R1
**Goal:** a booting Next.js 16 + TypeScript-strict app with the modular folder
structure, pinned toolchain, and clean git history.

> Each section below is **one commit** — self-contained, reviewable, leaves the repo
> in a working state. Run the steps, verify, then commit with the given message.
> Commit message convention (CLAUDE.md): Conventional Commits; end the body with the
> `Co-Authored-By` trailer when committing.

---

## Commit 1 — Scaffold Next.js 16 app

**Time:** half-day · **Complexity:** 1/5

**Steps**

1. Scaffold into the current directory (preserves existing `docs/`, `CLAUDE.md`,
   `*.md`):
   ```bash
   pnpm dlx create-next-app@latest . \
     --ts --app --src-dir --tailwind --eslint \
     --import-alias "@/*" --use-pnpm --no-git
   ```
2. If prompted about a non-empty directory, continue — docs/markdown do not conflict.
3. Initialize git ourselves (kept separate from the scaffolder):
   ```bash
   git init
   ```
4. Verify the app boots:
   ```bash
   pnpm dev   # open http://localhost:3000, then stop
   ```

**Verify**

- `pnpm dev` renders the default page, no console errors.
- `docs/`, `CLAUDE.md`, `DECISIONS-PENDING.md` still present and unchanged.

**Commit**

```
chore: scaffold Next.js 16 app (App Router, TS, Tailwind, pnpm)
```

---

## Commit 2 — Harden TypeScript to strict

**Time:** half-day · **Complexity:** 1/5

**Steps**

1. In `tsconfig.json` ensure under `compilerOptions`:
   ```jsonc
   "strict": true,
   "noUncheckedIndexedAccess": true,
   "noImplicitOverride": true,
   "noFallthroughCasesInSwitch": true,
   "forceConsistentCasingInFileNames": true
   ```
2. Confirm the `@/*` path alias points at `src/*`.
3. Typecheck:
   ```bash
   pnpm tsc --noEmit
   ```

**Verify**

- Typecheck passes with zero errors.
- No `any` introduced by the scaffold (search and replace if the template added any).

**Commit**

```
chore: enable strict TypeScript compiler options
```

---

## Commit 3 — Pin the toolchain

**Time:** half-day · **Complexity:** 1/5

**Steps**

1. Pin Node version — create `.nvmrc`:
   ```text
   22
   ```
2. Pin the package manager and engines in `package.json`:
   ```jsonc
   "packageManager": "pnpm@10",
   "engines": { "node": ">=22", "pnpm": ">=10" }
   ```
3. Add convenience scripts to `package.json` (used by later commits/CI):
   ```jsonc
   "scripts": {
     "dev": "next dev",
     "build": "next build",
     "start": "next start",
     "lint": "next lint",
     "typecheck": "tsc --noEmit"
   }
   ```

**Verify**

- `pnpm typecheck` and `pnpm lint` run via the new scripts.

**Commit**

```
chore: pin Node and pnpm versions
```

---

## Commit 4 — Establish modular folder structure

**Time:** half-day · **Complexity:** 1/5

**Steps**

1. Create the architecture-design §1 structure under `src/` (and siblings):
   ```bash
   mkdir -p src/modules src/shared/{components,hooks,utils,constants,types,validators} \
            src/lib src/config src/types messages tests
   ```
2. Add a `.gitkeep` (or short `README.md`) to each empty dir so git tracks it.
3. Add a top-level note in `src/modules/README.md` describing the per-module shape
   (`api/ services/ repositories/ validators/ types/ components/ hooks/`) referencing
   `docs/architecture-design.md` §1.

**Verify**

- `tree src -d -L 2` matches architecture-design §1.
- App still boots (`pnpm dev`).

**Commit**

```
chore: establish modular folder structure
```

---

## Commit 5 — Confirm path aliases & barrel conventions

**Time:** half-day · **Complexity:** 1/5

**Steps**

1. Ensure `tsconfig.json` `paths` includes the alias used across modules:
   ```jsonc
   "baseUrl": ".",
   "paths": { "@/*": ["./src/*"] }
   ```
2. Add a trivial import smoke check (e.g. a `src/shared/utils/index.ts` exporting a
   no-op) and import it in `app/page.tsx` to confirm the alias resolves, then revert
   the import if not needed.

**Verify**

- `pnpm typecheck` resolves `@/shared/...` without errors.

**Commit**

```
chore: verify @/* path alias resolution
```

---

## Definition of Done for R1

- [x] `pnpm install` clean; app boots — `pnpm build` compiles successfully (Next 16, Turbopack).
- [x] `pnpm typecheck` passes under strict mode; no `any`.
- [x] Node/pnpm pinned (`.nvmrc` = 22, `packageManager` = pnpm@10.33.0, `engines`).
- [x] Folder structure matches architecture-design §1.
- [x] `@/*` alias resolves (verified via typecheck smoke import).
- [x] Existing docs untouched.

**Status: R1 complete (2026-06-30).** Commits 3–4 still need to be committed to git
(structure + toolchain are in the working tree); Commit 5 produced no files.

> **Next:** R2 — Tooling & quality gates (Prettier, Husky, lint-staged, CI). R1 only
> establishes the scaffold and structure; linters/hooks/CI come in R2.
> </content>
