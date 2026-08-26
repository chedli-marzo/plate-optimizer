# Definition of Done

# Automated Sheet Nesting SaaS

**Status:** MVP
**Last Updated:** 2026-06-29

> A feature is **not done** until every item below is satisfied. This is the
> canonical checklist referenced by each `docs/features/NN-name.md` and enforced at
> PR review. It operationalizes PRD §12 and the `docs/principles.md` rules.
>
> "Where appropriate" appears only on tests — every other item is mandatory for any
> feature that ships UI or logic.

---

## Checklist

A feature is complete only when **all** of the following hold:

- [ ] ✅ **TypeScript compiles** — `tsc` passes under strict mode; no `any`, no
      `@ts-ignore` without a justified comment.
- [ ] ✅ **ESLint passes** — zero errors and zero warnings; no disabled rules
      without justification.
- [ ] ✅ **No duplicated code** — shared logic extracted to `shared/` or the owning
      module; no copy-paste across modules.
- [ ] ✅ **Responsive UI** — works mobile-first from 360px up through tablet and
      desktop; no horizontal overflow; touch targets >= 44px (principles §1).
- [ ] ✅ **Dark mode support** — built from semantic design tokens; verified in both
      light and dark themes; no hardcoded colors (principles §4).
- [ ] ✅ **i18n support** — no hardcoded user-facing strings; all copy via next-intl
      keys present in `messages/en.json` and `messages/fr.json` (principles §3).
- [ ] ✅ **Error handling** — services return typed errors; UI surfaces
      user-friendly messages; unexpected exceptions logged, never swallowed
      (architecture §16).
- [ ] ✅ **Loading states** — every async surface shows a loading indicator;
      skeletons or spinners; no blank flashes.
- [ ] ✅ **Empty states** — every list/collection has a meaningful empty state with
      a next action.
- [ ] ✅ **Unit tests (where appropriate)** — services, validators, and pure
      utilities covered; critical workflows have integration/e2e per architecture §20.
- [ ] ✅ **Documentation updated** — PRD / architecture / architecture-design / ADRs
      and the feature's own checklist file updated to match what shipped.

---

## Architecture Gates (also required)

Beyond the surface checklist, a feature must respect the structural rules — a PR
that passes the list above but violates these is **not done**:

- [ ] No business logic in UI components (principles §10).
- [ ] No Prisma access outside repositories; services never import Prisma directly.
- [ ] API routes / Server Actions stay thin: authenticate → authorize → validate →
      call service → map result (architecture-design §4).
- [ ] Every external input validated with Zod before the service line.
- [ ] Ownership/authorization enforced in the service, scoped to the current user.
- [ ] Accessibility baseline met: keyboard navigable, labeled controls, AA contrast
      in both themes (principles §2).

---

## How to use

- Copy the **Checklist** section into the bottom of each `docs/features/NN-name.md`.
- A reviewer ticks every box before merge; an unticked box blocks the merge.
- "Documentation updated" includes ticking the feature's own acceptance criteria.

---

## Related Documents

- `docs/PRD.md` §12 — product Definition of Done
- `docs/principles.md` — engineering principles this checklist enforces
- `docs/architecture.md`, `docs/architecture-design.md` — structural rules
- `docs/features/main.md` — MVP feature map
</content>
