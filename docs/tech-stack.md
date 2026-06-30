# Technology Stack

# Automated Sheet Nesting SaaS

**Status:** MVP
**Last Updated:** 2026-06-29

> The canonical technology choices for the project. Major decisions have (or will
> have) a record under `docs/adr/`. Where a choice is not yet final, it is marked
> **OPEN** with the deciding factor noted.

---

## Stack

| Layer                  | Choice                                                         | Status | Reference        |
| ---------------------- | -------------------------------------------------------------- | ------ | ---------------- |
| Framework              | **Next.js 16 (App Router)**                                    | Locked | ADR-001          |
| Language               | **TypeScript** (strict mode)                                   | Locked | CLAUDE.md        |
| ORM                    | **Prisma**                                                     | Locked | ADR-002          |
| Database               | **PostgreSQL**                                                 | Locked | ADR-002          |
| Authentication         | **Better Auth**                                                | Locked | ADR-006          |
| Payments               | **Stripe**                                                     | Locked | ADR-003          |
| Styling                | **Tailwind CSS**                                               | Locked | CLAUDE.md        |
| UI Components          | **shadcn/ui**                                                  | Locked | CLAUDE.md        |
| Forms                  | **React Hook Form + Zod**                                      | Locked | architecture §2  |
| Data Fetching (client) | **TanStack Query**                                             | Locked | architecture §2  |
| File Storage           | **Cloudflare R2** (S3-compatible)                              | Locked | ADR-007          |
| DXF Parsing            | **dxf-parser** + custom geometry layer                         | Locked | ADR-004          |
| Background Jobs        | **Inngest**                                                    | Locked | ADR-008          |
| Feature Flags          | **Typed, config-driven** (in-repo)                             | Locked | ADR-009          |
| Email                  | **Resend** (verification + password reset, via `EmailService`) | Locked | ADR-010          |
| Internationalization   | **next-intl**                                                  | Locked | architecture §19 |
| Testing                | **Vitest** (unit/integration) + **Playwright** (e2e)           | Locked | architecture §20 |
| Deployment             | **Vercel** (native Git deploy; CI verifies only)               | Locked | ADR-011          |
| CI                     | **GitHub Actions** (verify: typecheck/lint/format/build/test)  | Locked | ADR-011          |
| Managed Postgres       | **Neon**                                                       | Locked | ADR-005          |

---

## Notes & Rationale

- **Next.js 16** — App Router, React Server Components default (React 19.2); pin the major
  version and review caching behavior per data path (architecture-design R note).
- **DXF parsing** is not in the generic stack list but is the product's core input
  path; `dxf-parser` produces an entity AST and we own the geometry → polygon layer
  (ADR-004). It must be tracked as a first-class dependency.
- **Background jobs** ship behind a service interface from day one (principles §9);
  synchronous execution is the MVP implementation. The concrete provider
  (Trigger.dev vs Inngest) is only needed when the heaviest path — ACCURATE polygon
  nesting — moves off the request thread, before GA.
- **Testing** — Vitest for fast unit/integration of services, validators, and pure
  geometry; Playwright for the critical e2e flows (auth, upload, nesting, PDF) per
  architecture §20.
- **Storage abstraction** — modules depend on `lib/storage.ts`, never a provider SDK
  directly (architecture §10, risk R10), so the S3-compatible provider stays
  swappable.

---

## Resolved Decisions

All previously-open infrastructure decisions are resolved (2026-06-30) and recorded
as ADRs:

| Decision                | Choice                         | ADR     |
| ----------------------- | ------------------------------ | ------- |
| Managed Postgres host   | Neon                           | ADR-005 |
| Authentication provider | Better Auth                    | ADR-006 |
| File storage provider   | Cloudflare R2                  | ADR-007 |
| Background job runner   | Inngest                        | ADR-008 |
| Feature flags provider  | Typed, config-driven (in-repo) | ADR-009 |

> **Supabase considered and declined.** Supabase could have satisfied Postgres +
> auth + storage as one bundle. It was declined in favor of separated, best-of-breed
> services (Neon + Better Auth + R2): easier to evolve, swap, and scale each piece
> independently, and it keeps the core geometry/optimization engine independent of
> any single platform. Trade-off accepted: more vendors and more wiring.

---

## Related Documents

- `docs/adr/` — decision records (001 Next.js, 002 Prisma, 003 Stripe, 004 dxf-parser)
- `docs/architecture.md` §2 — technology stack overview
- `docs/architecture-design.md` — implementation design
- `docs/principles.md` §9 — background jobs principle
</content>
