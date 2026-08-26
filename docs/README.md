# Documentation map

Start here. Each topic has one home.

## By question

| Question                                       | Document                                                                    |
| ---------------------------------------------- | --------------------------------------------------------------------------- |
| I'm new — where do I start?                    | [onboarding.md](onboarding.md)                                              |
| What is the product, how do I run it?          | [../README.md](../README.md)                                                |
| How is the code structured?                    | [architecture.md](architecture.md)                                          |
| What does module X do, and how do I extend it? | [modules/](modules/)                                                        |
| How do I write code here?                      | [coding-standards.md](coding-standards.md) · [principles.md](principles.md) |
| What technology do we use, and why?            | [tech-stack.md](tech-stack.md) · [adr/](adr/)                               |
| How do I take a feature from idea to merge?    | [workflow.md](workflow.md)                                                  |
| When is a feature done?                        | [definition-of-done.md](definition-of-done.md)                              |
| How do I branch, commit, open a PR?            | [../CONTRIBUTING.md](../CONTRIBUTING.md)                                    |
| What is built, what is planned?                | [features/features.md](features/features.md)                                |
| What are the detailed feature specs?           | [features/](features/)                                                      |
| What does the product aim to be?               | [PRD.md](PRD.md)                                                            |
| How should the UI look?                        | [design-system.md](design-system.md)                                        |
| Why is this weird thing broken?                | [gotchas.md](gotchas.md)                                                    |
| What decisions were made and why?              | [adr/](adr/) (technical) · [features/](features/) (product)                 |
| What decision is still open and blocking?      | [../DECISIONS-PENDING.md](../DECISIONS-PENDING.md)                          |

AI agents start at [../CLAUDE.md](../CLAUDE.md).

## The documents

**Onboarding & workflow**

- [onboarding.md](onboarding.md) — what to read, how to set up, how to make a first change.
- [workflow.md](workflow.md) — the four development phases: requirements → user stories →
  implementation plan → implementation.
- [definition-of-done.md](definition-of-done.md) — the merge gate.

**Architecture & conventions**

- [architecture.md](architecture.md) — layers, modules, request flow, domain model,
  security, testing strategy.
- [modules/](modules/) — one reference per module (purpose, structure, ports, extension
  points). The most accurate description of the code.
- [coding-standards.md](coding-standards.md) — TypeScript, React, API, validation,
  naming, test naming.
- [principles.md](principles.md) — the ten non-negotiables and their precedence order.
- [design-system.md](design-system.md) — tokens, theming, component rules.
- [tech-stack.md](tech-stack.md) — the stack table with ADR references.

**Decisions**

- [adr/](adr/) — architectural decision records. Immutable: to change a decision, write a
  new ADR that supersedes the old one.

**Product**

- [PRD.md](PRD.md) — vision, users, scope. **Aspirational** — it describes the target
  product, not the current code.
- [features/features.md](features/features.md) — status board: implemented vs planned.
- [features/main.md](features/main.md) — feature IDs, order, dependency graph.
- [features/NN-name/](features/) — per-feature specification plus its `R1…Rn`
  implementation plans.

**Operational**

- [gotchas.md](gotchas.md) — non-obvious problems already solved. Read before debugging
  infrastructure.

## Source-of-truth order

1. Code, Prisma schema, tests
2. `adr/` (excluding superseded records)
3. `features/features.md` and `features/**`
4. `architecture.md`, `modules/`, `coding-standards.md`, `principles.md`
5. `PRD.md` (intent, not description)

`architecture-design.md` is a superseded design draft, kept for provenance only.

**If a document contradicts the code, the document is wrong** — fix the document.

## Keeping documentation honest

- Update the docs your change invalidates, in the same change.
- A new decision → an ADR ([adr/000-template.md](adr/000-template.md)).
- A feature ships or changes status → [features/features.md](features/features.md).
- A hard-won debugging insight → [gotchas.md](gotchas.md).
- Unknown information is written as `TODO`, never guessed.
