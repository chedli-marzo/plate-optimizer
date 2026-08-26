# ADR-014: Brevo as the email provider (supersedes ADR-010)

- **Status:** Accepted
- **Date:** 2026-08-26 (records a change made during FT-010 · R4 implementation)
- **Deciders:** Engineering

## Context

[ADR-010](010-resend-email.md) chose Resend for transactional email (verification and
password reset) behind the `EmailService` port. During implementation the provider was
changed to **Brevo**, and that is what shipped — but the decision was never recorded, so
`docs/tech-stack.md`, `docs/architecture.md` and `CONTRIBUTING.md` continued to name
Resend while the code, `.env.example` and CI all used Brevo.

Evidence of the as-built state:

- `src/server/email/providers/brevo.ts` — the only provider implementation
- `BREVO_API_KEY` — validated in `src/config/env.ts`, present in `.env.example` and in
  `.github/workflows/ci.yml`
- no `resend` dependency in `package.json`

## Decision

**Brevo** is the transactional email provider, used through the existing `EmailService`
port (`src/server/email`). ADR-010 is superseded.

## Options Considered

### Option A — Keep Brevo, record the decision (chosen)

- Pros: matches shipped, tested, deployed code; zero migration work; free tier covers MVP
  volume.
- Cons: ADR-010's original comparison is no longer the operative rationale.

### Option B — Migrate back to Resend to match ADR-010

- Pros: honours the original record.
- Cons: rework with no product benefit; changing working infrastructure to match a
  document inverts the source-of-truth order.

## Consequences

- The provider stays isolated behind `EmailService`; swapping again touches one adapter.
- Required env vars: `BREVO_API_KEY`, `EMAIL_FROM` (must be a verified sender),
  `EMAIL_FROM_NAME` (optional).
- ADR-010 is marked _Superseded by ADR-014_ and kept for provenance.
- _TODO: confirm the reason Resend was dropped (deliverability, pricing, or verification
  friction) — the original rationale was not written down._

## References

- [ADR-010](010-resend-email.md) — superseded
- [ADR-006](006-better-auth.md) — Better Auth, which triggers these emails
- `docs/features/01-authentication/R4-transactional-email.md`
