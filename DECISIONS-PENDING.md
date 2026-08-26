# Pending Decisions

> **Open decisions only.** A decision blocking implementation is added here, and is
> **removed** as soon as it is made — the outcome is then recorded where it belongs:
> a **technical** decision becomes an ADR under `docs/adr/`; a **product** decision goes
> into the feature specification it affects under `docs/features/`.
>
> This file is therefore usually empty. It is a queue, not a log.

**Last updated:** 2026-08-26

---

## Open

_None._

| #   | Decision | Options | Blocks | Owner | Target |
| --- | -------- | ------- | ------ | ----- | ------ |
| —   | —        | —       | —      | —     | —      |

---

## How to use

1. **Add** a row when a decision must be made before work can proceed. State the options
   and what it blocks — not a recommendation.
2. **Resolve** it with the owner.
3. **Remove** the row and record the outcome:
   - technical (stack, boundary, data access, infrastructure) → a new ADR
     (`docs/adr/000-template.md`), then add it to `docs/adr/README.md`;
   - product (pricing, limits, scope, UX rules) → the affected feature specification in
     `docs/features/`, and `docs/features/features.md` if the status changes.
4. Never leave a resolved decision here, and never let this file hold the only copy of an
   outcome.

## Where past decisions went

Every decision previously tracked here was resolved on 2026-06-30 and is recorded in its
proper home:

- Infrastructure and provider choices → `docs/adr/005`–`010`
  (Neon, Better Auth, Cloudflare R2, Inngest, feature flags, email — email was later
  superseded by [ADR-014](docs/adr/014-brevo-email.md)).
- Plan tiers and limits, free trial → `docs/features/10-billing/10-billing.md`.
- Upload path (server-mediated vs presigned) → `docs/features/03-file-upload/03-file-upload.md`.
- Material cost and density → `docs/features/05-sheet-constraints/05-sheet-constraints.md`.
- A consolidated summary of the product answers → `docs/architecture-design.md` §7.

## Related

- `docs/adr/` — where resolved technical decisions live
- `docs/features/` — where resolved product decisions live
- `docs/README.md` — documentation map
