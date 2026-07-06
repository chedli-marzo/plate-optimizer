# FT-000 · R7 — Feature Flags

**Parent:** [00-foundation.md](00-foundation.md) → Requirement R7
**Depends on:** R1 (scaffold), R2 (tooling). Standalone otherwise.
**Goal:** a typed, config-driven feature-flag layer so experimental capabilities ship
dark and are revealed deliberately — behind a service abstraction that a hosted
provider can replace later without touching callers ([ADR-009](../../adr/009-feature-flags.md)).

> **Branch:** `chore/ft-000-r7-flags` (off `develop`; per `CONTRIBUTING.md`).
> Each section is **one commit** — self-contained, leaves the repo working.

---

## Design

- **Typed, config-driven, no hosted provider** (ADR-009). Flags are defined in code,
  version-controlled, reviewable in PRs, and **static per deployment** — no user
  targeting or percentage rollouts (accepted MVP tradeoff).
- **Location:** `src/lib/flags.ts`. **Client-safe** (pure static config, no secrets,
  no DB) so it reads identically in Server Components, Client Components, and Server
  Actions. Not `server-only`, not in `server/db`.
- **Closed set of flags.** A `FeatureFlag` **string-literal union** is the single
  source of truth. Reads are typed against it, so an unknown flag is a **compile
  error, not a silent `undefined`** (edge case in `00-foundation.md`). The canonical
  seed list (all default **off**), referenced by later FTs:
  - `accurateNesting` — experimental polygon nesting (FT-060)
  - `aiPdfParsing` — future AI-assisted drawing extraction (roadmap)
  - `dxfExport` — future DXF export (roadmap)
- **Service abstraction (FP factory).** `createFeatureFlagService(config)` returns an
  immutable `FeatureFlagService` (`isEnabled(flag)`, `all()`). This is the swap point:
  a hosted provider (Vercel Flags / LaunchDarkly) can implement the same interface
  later with **zero caller changes**. The factory also makes tests trivial — pass a
  config with a flag flipped on, no global mutation.
- **Bound singleton.** `export const featureFlags = createFeatureFlagService(defaultFlags)`
  is the default app-wide instance callers import. Services that want to override for
  tests inject their own via the factory (DI).
- **Defaults are the config for the MVP.** Flipping a flag = editing `defaultFlags`
  (a reviewed code change — exactly the ADR-009 intent). Per-environment or env-var
  overrides are a **documented future extension** behind the same service, deliberately
  out of scope now (keeps it simple; principles §simplicity).

---

## Commit 1 — Feature-flag module

**Time:** half-day · **Complexity:** 2/5

**Steps**

1. `src/lib/flags.ts`:
   - `export type FeatureFlag = "accurateNesting" | "aiPdfParsing" | "dxfExport"`.
   - `export type FeatureFlagConfig = Readonly<Record<FeatureFlag, boolean>>`.
   - `export const defaultFlags: FeatureFlagConfig` — **all `false`** (the `Record`
     type forces every flag to be listed, so adding a flag to the union without a
     default is a compile error).
   - `export interface FeatureFlagService { isEnabled(flag: FeatureFlag): boolean; all(): FeatureFlagConfig }`.
   - `export const createFeatureFlagService = (config: FeatureFlagConfig): FeatureFlagService => ({ ... })`
     — returns a frozen object; `all()` returns a readonly copy.
   - `export const featureFlags = createFeatureFlagService(defaultFlags)`.

**Verify**

- `pnpm typecheck`, `pnpm lint`, `pnpm build` pass.
- A quick type probe: `featureFlags.isEnabled("nope")` is a **type error**; remove it.

**Commit**

```
feat: add typed, config-driven feature flags
```

---

## Commit 2 — Dev visibility + usage note

**Time:** half-day · **Complexity:** 1/5

**Steps**

1. Add a **Feature Flags** entry to the `/dev` component gallery
   (`src/app/dev/component-gallery.tsx`) listing each flag and its current state
   (reads `featureFlags.all()`) — a quick way to see what's on per deployment.
2. Document the usage contract at the top of `src/lib/flags.ts` (short JSDoc):
   read via `featureFlags.isEnabled("...")` in server/client/actions; **never** gate
   security-sensitive logic on a flag alone; flip by editing `defaultFlags`.

**Verify**

- `/dev` shows all three flags **off**.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build` pass.

**Commit**

```
feat: surface feature-flag states in the dev gallery
```

---

## Test Requirements

The following automated tests must exist once **R9 (Testing Harness)** is
implemented. R7 ships the code; tests are authored in R9.

### Unit

- `createFeatureFlagService` returns the configured value for each flag
  (`isEnabled` true/false as configured).
- All **seed flags default to `false`** (`defaultFlags`).
- `all()` returns every flag and is not mutable by the caller.
- **Type test:** `isEnabled("<unknown>")` fails to compile (unknown key is a type
  error, not `undefined`).

### Integration / E2E

- _N/A_ — pure in-memory config, no IO, no route surface of its own.

---

## Definition of Done for R7

- [ ] `src/lib/flags.ts` exports the `FeatureFlag` union, `defaultFlags` (all off),
      `FeatureFlagService`, `createFeatureFlagService`, and the `featureFlags` singleton.
- [ ] Reads are typed — an unknown flag is a compile error.
- [ ] All three seed flags (`accurateNesting`, `aiPdfParsing`, `dxfExport`) default off.
- [ ] Service abstraction lets a hosted provider replace the impl without caller changes.
- [ ] Module is client-safe (no secrets, no DB, not `server-only`).
- [ ] `/dev` gallery shows flag states.
- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build` pass.

> **Next:** R8 — Logging (`logger` structured impl behind the R6 seam).
