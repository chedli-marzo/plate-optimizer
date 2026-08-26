# ADR-010: Resend as the email provider

- **Status:** Superseded by [ADR-014](014-brevo-email.md) — the shipped provider is Brevo
- **Date:** 2026-06-30
- **Deciders:** Engineering

## Context

Better Auth (ADR-006) handles authentication in-app but does not send email. The
MVP needs transactional email for **email verification** and **password reset**.
Billing receipts are sent by Stripe (ADR-003), not by us. Tracked as decision D6 in
`DECISIONS-PENDING.md`.

Emails required in the MVP:

- Email verification
- Password reset
- (Billing receipts — handled by Stripe)
- (Optional future notifications)

## Decision

Use **Resend** as the transactional email provider, accessed through an
application-level `EmailService` abstraction so the provider stays swappable.

## Options Considered

### Option A — Resend (chosen)

- Pros: Excellent Next.js integration; simple API; good deliverability; generous
  free tier for an MVP; easy to migrate later since sending is behind `EmailService`.
- Cons: Another vendor; deliverability tuning still our responsibility at scale.

### Option B — AWS SES

- Pros: Cheap at scale; mature.
- Cons: Heavier setup (domain/identity verification, sandbox exit); poorer DX for an
  MVP.

## Consequences

- All email sending goes through `EmailService`; no module calls the Resend SDK
  directly — provider is swappable without touching business logic.
- Verification + password-reset emails are provisioned in FT-010 alongside Better
  Auth.
- Billing receipts remain Stripe's responsibility (ADR-003).
- Future notifications can be added as `EmailService` calls, optionally dispatched
  via Inngest background functions (ADR-008).

## References

- `DECISIONS-PENDING.md` D6
- ADR-006 (Better Auth), ADR-003 (Stripe), ADR-008 (Inngest)
- `docs/features/main.md` FT-010
</content>
