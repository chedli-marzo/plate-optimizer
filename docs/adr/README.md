# Architecture Decision Records (ADR)

This directory records **significant architectural decisions** for the Automated
Sheet Nesting SaaS.

An ADR captures a single decision: its context, the options considered, the choice
made, and its consequences. ADRs are immutable once accepted — to change a
decision, write a new ADR that **supersedes** the old one (link both ways).

## Conventions

- Files are numbered sequentially: `NNN-short-title.md` (e.g. `005-better-auth.md`).
- Copy [`000-template.md`](000-template.md) to start a new record.
- Status is one of: `Proposed`, `Accepted`, `Deprecated`, `Superseded by ADR-NNN`.
- Keep each ADR focused on **one** decision.

## Index

| ADR                                | Title                                                   | Status                     |
| ---------------------------------- | ------------------------------------------------------- | -------------------------- |
| [001](001-nextjs.md)               | Next.js App Router as the application framework         | Accepted                   |
| [002](002-prisma.md)               | Prisma + PostgreSQL for persistence                     | Accepted                   |
| [003](003-stripe.md)               | Stripe for subscription billing                         | Accepted                   |
| [004](004-dxf-parser.md)           | DXF parsing library for part detection                  | Accepted                   |
| [005](005-neon-postgres.md)        | Neon as the managed PostgreSQL host                     | Accepted                   |
| [006](006-better-auth.md)          | Better Auth as the authentication provider              | Accepted                   |
| [007](007-cloudflare-r2.md)        | Cloudflare R2 for file storage                          | Accepted                   |
| [008](008-inngest.md)              | Inngest as the background job runner                    | Accepted (not implemented) |
| [009](009-feature-flags.md)        | Typed, config-driven feature flags                      | Accepted                   |
| [010](010-resend-email.md)         | Resend as the email provider                            | Superseded by ADR-014      |
| [011](011-vercel-native-deploy.md) | Vercel-native deployments (CI verifies, Vercel deploys) | Accepted                   |
| [012](012-data-access-layer.md)    | Layered, functional data-access layer (`src/server`)    | Accepted                   |
| [013](013-logging.md)              | Dual-runtime logging (custom client/edge + Pino server) | Accepted                   |
| [014](014-brevo-email.md)          | Brevo as the email provider (supersedes ADR-010)        | Accepted                   |

</content>
</invoke>
