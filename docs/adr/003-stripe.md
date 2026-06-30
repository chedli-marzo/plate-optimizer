# ADR-003: Stripe for subscription billing

- **Status:** Accepted
- **Date:** 2026-06-29
- **Deciders:** Engineering

## Context

The product is a SaaS with subscription conversions as a success metric
(PRD §9). The Billing module owns subscription state and usage limits
(architecture §7). Requirements: secure payment handling (PRD §8), rate-limited
and verified webhooks (architecture §15), and subscription state mirrored into
our `Subscription` table (architecture §8).

We do not want to handle raw card data (PCI scope) or build invoicing, tax, and
dunning ourselves.

## Decision

Use **Stripe** for checkout, subscriptions, and the customer portal. Payment
flows go through **Stripe-hosted Checkout** so card data never touches our
servers. Stripe is the source of truth for billing; we mirror minimal state into
`Subscription` via **verified webhooks**.

Billing logic lives in `modules/billing` services (e.g. `CreateCheckoutService`,
architecture §9). The webhook route only verifies the signature, validates, and
delegates to a service.

## Options Considered

### Option A — Stripe (chosen)

- Pros: Industry standard; hosted Checkout keeps us out of PCI scope; built-in
  subscriptions, customer portal, tax, dunning; excellent docs and TS SDK;
  webhook signing.
- Cons: Transaction fees; webhook plumbing and idempotency required; vendor
  lock-in for billing primitives.

### Option B — Paddle / Lemon Squeezy (merchant of record)

- Pros: Handles global sales tax/VAT as MoR; simpler tax compliance.
- Cons: Less flexible APIs; higher fees; weaker fit for fine-grained usage limits
  at MVP.

### Option C — Self-managed payments (PSP + custom billing)

- Pros: Full control.
- Cons: Large PCI burden; must build subscriptions, invoicing, retries — out of
  scope for the MVP and a security liability.

## Consequences

- Subscription lifecycle is event-driven: webhooks must be **idempotent**,
  **signature-verified**, and **rate-limited** (architecture §15). Log payment
  events without sensitive data (architecture §17).
- Our DB holds only derived state (plan, status, period end); Stripe remains
  authoritative — reconciliation handled on webhook receipt.
- Usage limits (architecture §7) read from mirrored subscription state.
- We accept Stripe fees and lock-in in exchange for staying out of PCI scope.

## References

- `docs/PRD.md` §8 Security, §9 Success Metrics
- `docs/architecture.md` §7, §9, §15, §17
</content>
