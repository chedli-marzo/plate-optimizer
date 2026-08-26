# Development workflow

Four phases, from an idea to merged code. Each phase produces a written artifact that the
next phase depends on. Engineers and AI agents both work through these phases; the
engineer approves each transition.

```text
1. Requirements  →  docs/features/NN-name/NN-name.md      (specification)
2. User stories  →  same file: stories + acceptance criteria + edge cases
3. Plan          →  docs/features/NN-name/R1…Rn.md        (design, no code)
4. Implementation → code + tests + documentation, one commit per plan section
```

Every feature has an ID (`FT-NNN`) registered in
[`features/main.md`](features/main.md) and a status row in
[`features/features.md`](features/features.md). Existing feature folders are the format
reference — `05-sheet-constraints/` is a clean example of a specification plus `R` plans.

Small changes do not need four documents; see [Smaller changes](#smaller-changes).

---

## Phase 1 — Requirements

**Goal:** a written specification someone else could build from.

**Do**

- State the **business goal** first: whose problem, what it costs them today.
- Separate **functional** requirements (what the system does) from **non-functional** ones
  (performance, security and authorization, i18n EN + FR, accessibility, quota/cost
  impact, observability).
- Name the modules likely affected and any data-model impact.
- Write an explicit **Out of scope** list.
- Record **open decisions** with an owner. Open decisions block Phase 3, not Phase 1.

**Don't** invent business rules, limits or prices. An unknown is an open decision.

**Engineer:** owns the business goal, priorities and trade-offs; resolves open decisions.

**AI agent:** asks clarifying questions _before_ drafting; produces the specification;
proposes the non-functional requirements that were forgotten; flags conflicts with an
existing ADR, module or shipped behaviour; never fills a gap with an assumption.

**Output:** `docs/features/NN-name/NN-name.md`.

---

## Phase 2 — User stories

**Goal:** testable slices of user value with unambiguous acceptance criteria.

**Format**

```markdown
### US-1 — Engineer sees the layout refresh after nesting

**As a** fabrication engineer
**I want** the workspace to update when a nesting run finishes
**So that** I can see the result without reloading the page

**Acceptance criteria**

- [ ] Given a project with confirmed parts, when I trigger a nesting run, then the
      control shows a pending state until the run resolves.
- [ ] Given the run succeeds, then the summary and the sheet layout show the new job
      without a manual reload.
- [ ] Given the run fails because a part exceeds the sheet, then the error message names
      the offending part.
```

**Rules**

- Acceptance criteria are **Given / When / Then** and independently verifiable. Each one
  should become a test in Phase 3.
- One story equals one user-visible outcome.
- Non-functional constraints are criteria too ("renders without horizontal overflow at
  360px", "no untranslated string in EN or FR").
- List **edge cases** explicitly: empty, unauthorized, foreign resource, concurrent
  action, oversized input, provider failure.

**Engineer:** confirms the stories describe the value they want and accepts the criteria.

**AI agent:** converts the specification into stories; rewrites vague criteria into
measurable ones; proposes edge cases from the existing module behaviour (for example the
`NOT_FOUND`-for-foreign rule, quota limits, or work caps).

---

## Phase 3 — Implementation planning

**Goal:** the design is reviewable **before** code exists. This phase is why the codebase
is consistent — do not skip it.

Split the feature into requirements `R1…Rn`, bottom-up. The usual shape:

```text
R1  schema + migration
R2  repository + service + validators + DI wiring
R3  transport (route handler and/or Server Action)
R4  UI
R5  tests + wrap-up
```

Each `R` document states — **without code**:

- **Inspect the existing architecture.** Which pattern this mirrors, and where
  (`docs/modules/<module>.md`, the nearest existing service/repository). New abstractions
  need a justification here, not in the pull request.
- **Affected modules** and the exact integration points — which ports are needed, which
  DI wiring changes, which transports.
- **Technical approach**: interfaces, types, services, repositories, algorithms.
- **Risks** and their mitigation (data loss, performance, boundary violations, rollback).
- **Tests**: unit / integration / E2E, derived from the Phase 2 acceptance criteria.
- **Migration and versioning**: is the migration additive? Does packing output change
  (`ALGORITHM_VERSION`)? Does a stored JSON shape change (`SNAPSHOT_VERSION`)? Does a
  persisted contract need a compatibility note?
- **Commits**: one section per commit, each leaving the repository working, with the exact
  commit message.
- **Branch**: `feat/<ft-id>-r<n>-<slug>`, branched off the feature branch.
- **Definition of Done for this R**.

**Don't** plan a cross-module import — plan a port. Don't design a new abstraction where
an existing one fits.

**Engineer:** reviews and approves the plan. This is the cheapest place to change
direction.

**AI agent:** reads the module documentation and the neighbouring code first; proposes the
`R` split; writes the plans; states explicitly where the plan reuses an existing pattern;
raises anything that would violate the constraints in [`../CLAUDE.md`](../CLAUDE.md) §3.

**Gate:** no implementation starts until the plan is approved.

---

## Phase 4 — Implementation

Work one plan section at a time:

1. Implement the section, following the module's existing patterns.
2. Write the tests the plan specified.
3. Run `pnpm typecheck && pnpm lint && pnpm test` locally.
4. Commit with the message the plan specified (single-line Conventional Commit).

When a requirement is complete, merge its branch **locally** into the feature branch — no
pull request per requirement.

When the feature is complete:

- Run the full gate: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`
  (plus `pnpm bench:nesting` for nesting-engine changes).
- **Verify every acceptance criterion** from Phase 2, one by one.
- Tick [`definition-of-done.md`](definition-of-done.md).
- Update documentation: the module document, the feature specification,
  [`features/features.md`](features/features.md), an ADR if a decision was made, and
  [`gotchas.md`](gotchas.md) if something non-obvious bit you.
- Open **one pull request** from the feature branch into `develop`.

**Engineer:** reviews, decides when to commit and merge, and owns the release.

**AI agent:** implements incrementally; runs the commands and reports their **real**
output; never claims a check passed without running it; never weakens a test to make it
pass; **never commits or pushes automatically**. If the plan turns out to be wrong,
stops, says so, and updates the plan document — recording a disproved hypothesis is
normal here (see `features/14-mutation-ui-freshness/` for a precedent).

---

## Smaller changes

A bug fix or a one-file change does not need four documents. The minimum bar:

- A sentence describing the problem and the cause.
- A test that fails before the change and passes after.
- The applicable Definition of Done items.

Use the full four phases when the change touches the data model, a module boundary, a
persisted contract, or nesting output.

---

## Related

- [`../CONTRIBUTING.md`](../CONTRIBUTING.md) — branches, commits, pull requests, CI
- [`definition-of-done.md`](definition-of-done.md) — the merge gate
- [`architecture.md`](architecture.md) and [`modules/`](modules/) — what to inspect in
  Phase 3
- [`../CLAUDE.md`](../CLAUDE.md) — the rules an AI agent follows in every phase
