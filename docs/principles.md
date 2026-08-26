# Project Principles

# Automated Sheet Nesting SaaS

**Status:** MVP
**Last Updated:** 2026-06-29

> The non-negotiable engineering principles for this project. They sit above
> feature work: every PR is reviewed against them, and they form part of the
> Definition of Done (PRD §12). Where a principle creates tension with another
> document, the tension is flagged explicitly rather than silently resolved.

---

## 1. Mobile-first

**Principle:** Design and build for the smallest viewport first, then enhance
upward to tablet and desktop.

**Why:** Mobile-first forces clear content priority and a working layout under the
tightest constraints; scaling up is easier than cramming down.

**How to apply:**

- Author Tailwind styles base-first (unprefixed = mobile), add `sm:`/`md:`/`lg:`
  as progressive enhancement.
- Touch targets >= 44px; no hover-only interactions.
- Verify every screen at 360px width before sign-off.

> ⚠ **Tension with PRD §8** ("Desktop remains the primary experience"). Reconcile:
> mobile-first is the _build methodology_ (layout must work small-up); desktop
> remains the _primary optimization target_ for dense views (parts table, nesting
> canvas). Mobile-first does not mean mobile-optimized-only.

---

## 2. Accessibility

**Principle:** The app is usable by keyboard and assistive technology by default,
not as a retrofit.

**Why:** Accessibility is a correctness and inclusion requirement (PRD §8), and
accessible markup is also more testable and more robust.

**How to apply:**

- Semantic HTML; ARIA only to fill gaps, never to replace semantics.
- Full keyboard navigation; visible focus states; logical tab order.
- WCAG AA contrast in both themes; label every input and icon button.
- Prefer shadcn/ui primitives (built on accessible Radix) over hand-rolled widgets.

---

## 3. i18n-first

**Principle:** No user-facing string is hardcoded. Every string is a translation
key from day one.

**Why:** Retrofitting i18n is expensive and error-prone; the MVP already targets
English + French with more languages on the roadmap (PRD §8).

**How to apply:**

- All copy via next-intl keys; lint/PR-reject string literals in JSX.
- Keys live in `messages/{en,fr}/`; add new keys in the same PR as the UI.
- Use logical CSS properties (`ms`/`me`, not `ml`/`mr`) to stay RTL-ready for
  Arabic (roadmap).
- Format dates, numbers, and units through the i18n layer, never manually.

---

## 4. Dark mode first

**Principle:** Both themes are first-class; design tokens drive color, never
hardcoded values.

**Why:** Theming added late leaks hardcoded colors everywhere. Token-driven
styling makes light/dark a swap, not a rewrite (PRD §8 Theme).

**How to apply:**

- Use semantic Tailwind/shadcn tokens (`bg-background`, `text-foreground`); never
  raw hex or named colors in components.
- Every component reviewed in both themes before sign-off.
- Verify contrast (Principle 2) in both themes.

---

## 5. Testable architecture

**Principle:** Code is structured so that business logic can be tested without a
browser, network, or real database.

**Why:** Correctness is the top project priority (PRD §13). Testability is a direct
consequence of clean boundaries — if it's hard to test, the design is wrong.

**How to apply:**

- Business logic in pure services returning typed `Result` — unit-testable in
  isolation.
- Repositories behind interfaces so services test against fakes (see Principle 6).
- Pure geometry helpers (`shared/utils/geometry`) covered by golden-file tests.
- Test layering (architecture §20): unit (services/utils/validators), integration
  (api/db), e2e (auth, upload, nesting, PDF).

---

## 6. Dependency Injection where appropriate

**Principle:** Services receive their collaborators (repositories, storage, clients)
rather than constructing or importing them directly — _where it adds testability or
swappability_, not dogmatically everywhere.

**Why:** Injection decouples business logic from infrastructure, enabling the fakes
that make Principle 5 possible and the storage abstraction in ADR/architecture §10.
"Where appropriate" guards against over-abstraction (CLAUDE.md: avoid unnecessary
abstractions).

**How to apply:**

- A service depends on a repository _interface_, passed in — not on Prisma or a
  concrete class.
- Infra clients (storage, Stripe, mailer) injected via constructor/factory args.
- Skip DI for pure functions and trivial leaf utilities — direct import is fine.

---

## 7. Feature modules

**Principle:** Code is organized by business domain (vertical slices), not by
technical layer. Each module is self-contained and loosely coupled.

**Why:** Domain modules keep related code together, enforce boundaries, and let
modules later extract into services without touching the frontend (architecture
§21).

**How to apply:**

- `modules/<domain>/` owns `domain/ repositories/ services/ validators/ components/
constants/` and its error-presentation map (`src/modules/README.md`,
  `docs/architecture.md` §4). Transports live in `src/app/`, not inside a module.
- **A module never imports another module.** Cross-domain access goes through a locally
  declared structural port, satisfied in the composition root `src/server/di.ts` — never
  by importing another module's service or repository.
- `shared/` holds reusable, business-logic-free code only.

---

## 8. Server Actions preferred

**Principle:** Prefer Next.js Server Actions for mutations driven by the UI; reserve
route handlers for webhooks, file streaming, polling, and non-browser clients.

**Why:** Server Actions are colocated, typed end-to-end, and remove manual fetch
plumbing — less surface area, fewer bugs (architecture-design §4).

**How to apply:**

- Project rename, part edits, settings, etc. -> Server Actions in `src/app/`, colocated
  with the page that uses them (a module component receives the action as a prop).
- Stripe webhook, PDF stream, nesting-job polling -> route handlers.
- Either way: authenticate -> authorize -> Zod-validate -> call service. Same rule,
  same thinness.

---

## 9. Background jobs for heavy work

**Principle:** Long-running or resource-heavy work (large DXF parsing, polygon
nesting, PDF generation) runs as a background job, not inline in a request.

**Why:** Heavy work inline risks function timeouts and blocks the UI (architecture
-design risks R2, R7). Job + status records keep the UX responsive (PRD §8).

**How to apply:**

- Persist a job record (`NestingJob.status`) and poll; never hold a request open
  for heavy compute.
- Design every heavy operation behind a service interface so the executor (sync vs
  worker) is swappable without API/UI change.

> ⚠ **Tension with architecture §18** ("MVP: long-running jobs execute
> synchronously"). Reconcile: the _contract_ (job record + polling + service
> boundary) ships in the MVP so synchronous execution can be swapped for a worker
> (Inngest/Trigger.dev) with no API/UI change. Treat sync execution as the MVP
> implementation of a background-job-shaped interface, not a violation. Promote the
> heaviest path (ACCURATE nesting) to a real worker before GA.

---

## 10. No business logic inside UI

**Principle:** Components render and capture input. They never contain business
rules, database access, or domain calculations.

**Why:** Logic in UI is untestable, unreusable, and couples rules to rendering —
the opposite of Principles 5 and 7 (CLAUDE.md React + architecture rules).

**How to apply:**

- Components call Server Actions / services; they do not compute utilization,
  validate domain rules, or query data directly.
- Derive/format for display only; all decisions happen server-side in services.
- Default to Server Components; Client Components only for interactivity.

---

## Precedence

When documents conflict, resolve in this order:

1. Code, Prisma schema, and tests (current behaviour)
2. `docs/adr/` (explicit decisions; a superseded ADR does not count)
3. `docs/features/features.md` + `docs/features/**` (current product status)
4. `docs/architecture.md`, `docs/modules/`, this document, `docs/coding-standards.md`
5. `docs/PRD.md` (product intent — aspirational, not a description of the code)

`docs/architecture-design.md` is a superseded draft and is not a source of truth.

Where a principle here refines or supersedes an older doc, the tension is flagged
inline above and should be reconciled in the affected document during the relevant
feature.

---

## Related Documents

- `docs/README.md` — documentation map
- `docs/PRD.md`, `docs/architecture.md`, `docs/modules/`
- `docs/adr/` — stack decision records
- `docs/features/main.md` — MVP feature map
</content>
