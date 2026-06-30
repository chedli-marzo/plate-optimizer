# Pending Decisions

> Open decisions blocking implementation. Each must be resolved (and recorded as an
> ADR under `docs/adr/`) before its target feature is built. Update the **Status**
> column as decisions land, then move the record into an ADR.

**Last Updated:** 2026-06-30 — _all tracked decisions resolved_

---

## Technical Decisions

| #   | Decision                | Choice                          | Status                 | ADR     |
| --- | ----------------------- | ------------------------------- | ---------------------- | ------- |
| D1  | Managed Postgres host   | **Neon**                        | ✅ Resolved 2026-06-30 | ADR-005 |
| D2  | Authentication provider | **Better Auth**                 | ✅ Resolved 2026-06-30 | ADR-006 |
| D3  | File storage provider   | **Cloudflare R2**               | ✅ Resolved 2026-06-30 | ADR-007 |
| D4  | Background job runner   | **Inngest**                     | ✅ Resolved 2026-06-30 | ADR-008 |
| D5  | Feature flags provider  | **Typed, config-driven**        | ✅ Resolved 2026-06-30 | ADR-009 |
| D6  | Email provider          | **Resend** (via `EmailService`) | ✅ Resolved 2026-06-30 | ADR-010 |

> **Supabase considered and declined.** It could have collapsed D1+D2+D3 into one
> bundle (Postgres + auth + storage), but separated best-of-breed services were
> chosen instead (Neon + Better Auth + R2) — easier to evolve/swap/scale each piece,
> and keeps the core engine platform-independent. See ADR-005.

---

## Product / Business Decisions (PRD gaps)

These were PRD gaps. All resolved 2026-06-30 with deliberately simple MVP answers
that can evolve after user feedback (product decisions — documented here, not as
ADRs).

| #   | Question                      | MVP Decision                                                                                                                                                                                                           | Status      | Affects                     |
| --- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | --------------------------- |
| P1  | Plan tiers & limits           | **Free + single Pro plan.** Free: 3 projects, 10 nesting runs/month, DXF only. Pro (€19–29/mo): unlimited projects, unlimited nesting, PDF reports, priority processing. Refine pricing after feedback.                | ✅ Resolved | `UsageLimitService`, FT-100 |
| P2  | Upload path                   | **Server-mediated** (Browser → Next.js → R2) for MVP — simpler validation/security/debugging. Migrate to presigned URLs later if file size/throughput demands; `UploadService` abstraction keeps the swap transparent. | ✅ Resolved | FT-030, risk R4             |
| P3  | Material → cost               | **User enters cost per sheet**; app computes `total sheets × cost per sheet`. No external catalog in MVP.                                                                                                              | ✅ Resolved | `MetricsService`, FT-070    |
| P3b | Material density (for weight) | **User-editable density with sensible defaults.** Weight metric stays in the MVP. No external catalog; future material library can supply default densities.                                                           | ✅ Resolved | `MetricsService`, FT-070    |
| P4  | Free trial                    | **No free trial in the MVP.** Users get the Free plan by default; upgrading unlocks Pro limits immediately. Trial can be added later without changing billing architecture.                                            | ✅ Resolved | FT-100                      |

> **P1 does not block development.** Build behind the typed feature-flag + plan
> abstraction (ADR-009); the concrete tier numbers can change without code changes
> beyond config. The `Subscription.plan` enum narrows to `FREE | PRO` for the MVP
> (BUSINESS deferred).
>
> **P3 cost is fully user-driven:** cost = `sheets × costPerSheet`. Weight (P3b) =
> derived from part area × thickness × density, with density user-editable and
> seeded from sensible per-material defaults — no external catalog needed.

---

## Resolution Log

_Record decisions here as they land, then create the ADR:_

| Date       | Decision                   | Choice                                         | ADR         |
| ---------- | -------------------------- | ---------------------------------------------- | ----------- |
| 2026-06-30 | D1 Managed Postgres host   | Neon                                           | ADR-005     |
| 2026-06-30 | D2 Authentication provider | Better Auth                                    | ADR-006     |
| 2026-06-30 | D3 File storage provider   | Cloudflare R2                                  | ADR-007     |
| 2026-06-30 | D4 Background job runner   | Inngest                                        | ADR-008     |
| 2026-06-30 | D5 Feature flags provider  | Typed, config-driven                           | ADR-009     |
| 2026-06-30 | D6 Email provider          | Resend                                         | ADR-010     |
| 2026-06-30 | P1 Pricing plans           | Free + single Pro plan                         | — (product) |
| 2026-06-30 | P2 Upload path             | Server-mediated; presigned later               | — (product) |
| 2026-06-30 | P3 Material cost           | User-entered cost per sheet                    | — (product) |
| 2026-06-30 | P3b Material density       | User-editable density + defaults; weight stays | — (product) |
| 2026-06-30 | P4 Free trial              | No trial in MVP                                | — (product) |

> All tracked decisions are now resolved. This file stays as the historical log;
> new decisions append here and graduate to ADRs (technical) or feature docs
> (product).

---

## Related Documents

- `docs/tech-stack.md` — full stack, marks OPEN rows
- `docs/architecture-design.md` §7 — product open questions
- `docs/features/main.md` — feature order
- `docs/adr/` — where resolved decisions are recorded
</content>
