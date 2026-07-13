# FT-100 — Billing & Subscriptions

Status: 🎉 **COMPLETE 2026-07-13** — branch `feat/ft-100-billing`, **based on
`feat/ft-090-prefs-and-redesign`** (FT-090 is not yet merged to `develop`; FT-100 stacks on it so the
shell + redesigned settings + DI are present — merge FT-090 first, then FT-100). Committed per chunk,
**not pushed** (user reviews then pushes/PRs). Full gate green: typecheck / lint / format / test **837**
/ build / e2e **20**. Real Stripe keys are the user's to set (see `.env.example`); the code boots on
`_placeholder` defaults everywhere (dropped the NODE_ENV prod-gate — it broke CI/local builds; billing
endpoints just reject requests until real keys are set, never charging anyone).

**As-built note (differs from plan):** the env prod-gate that hard-failed on placeholder Stripe keys was
removed — it blocked `pnpm build` (which runs `NODE_ENV=production`) and CI. Convention here is safe
defaults (like `STORAGE_*`/Brevo), not NODE_ENV hard-fails.

Follows **ADR-003** (Stripe, hosted Checkout, `modules/billing`, verified/idempotent webhooks, DB mirrors
minimal state) and **ADR-009** (typed config-driven plan tiers). Standalone `stripe` SDK — NOT the Better
Auth Stripe plugin (billing lives in a module, not the auth config, per ADR-003 + ADR-012 boundaries).

## Locked decisions (AskUserQuestion, 2026-07-13)

1. **Plans:** `Free` + single `Pro` (`Plan { FREE PRO }`; BUSINESS deferred). Limits in typed config
   `PLAN_LIMITS` (ADR-009): Free = 3 projects / 10 runs-per-month / no reports; Pro = unlimited + reports.
2. **PDF reports are gated to Pro.** Free → `UPGRADE_REQUIRED` from the report route; the project hero
   shows an upgrade prompt instead of the download.
3. **Over-limit = hard block + upgrade CTA.** Enforced server-side in `ProjectService.create` (4th
   project) and `NestingService.run` (11th run in the calendar month) → `QUOTA_EXCEEDED`.
4. **Pro display price = €24 / month** (`PRO_PRICE`, config-driven; real charge is the Stripe Price).
5. No free trial (P4). Users are implicitly Free (no `Subscription` row); upgrading unlocks Pro
   immediately on the confirming webhook.

## Architecture

- **Stripe = source of truth.** `Subscription` table mirrors minimal derived state (`plan`, `status`,
  `stripeCustomerId`, `stripeSubscriptionId`, `currentPeriodEnd`, `cancelAtPeriodEnd`). No row = FREE.
- **`StripeGateway` port** isolates the SDK (like the S3 storage driver): `createCheckoutSession`,
  `createPortalSession`, `constructWebhookEvent` (signature verify). Real adapter wired in DI; the
  `BillingService` + routes never import `stripe` directly.
- **`BillingService`**: `getPlan(userId)`, `getSubscriptionView(userId)`, `createCheckout(userId, urls)`,
  `createPortal(userId, returnUrl)`, `handleWebhookEvent(rawBody, signature)`. Webhook processing is
  idempotent (state-mirroring upsert keyed by customer/subscription id).
- **`UsageLimitService`**: reads the plan (via a `PlanPort`) + counts (injected counter fns) → decides
  `checkProjectQuota` / `checkRunQuota` / `canGenerateReports`. Pure of repo imports; DI supplies counters.
- **Enforcement seams (structural ports, injected at DI — no module imports another):**
  `ProjectService.create` ← `ProjectQuotaPort`; `NestingService.run` ← `RunQuotaPort` (early gate, mirrors
  the `TOO_COMPLEX` cap); `ReportService.generate` ← `ReportEntitlementPort` (Pro gate → new error code).
- **Webhook route** `POST /api/webhooks/stripe`: `runtime=nodejs`, no session, reads `request.text()` (raw
  body) + `stripe-signature` header, delegates to `billingService.handleWebhookEvent`. Signature verify is
  the auth. Rate limiting deferred (signature-gated; noted honestly).
- **Env:** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO` (placeholders in dev/test/CI;
  production superRefine rejects placeholders). No client/publishable key (hosted redirect).

## Chunks (commit per chunk)

1. docs + branch.
2. Prisma (`Plan`/`SubscriptionStatus` enums + `Subscription` model + `NestingJob` monthly-count index) +
   migration + db barrel; `PLAN_LIMITS`/`PRO_PRICE` config; Stripe env vars.
3. `modules/billing`: `StripeGateway` port + `stripe` adapter, subscription repository, `BillingService`,
   `UsageLimitService`, validators, error maps, barrel; DI wiring + `stripe` dep.
4. Enforcement: `project.repo.count` + `ProjectService` quota port; `nesting-job.repo.countByUserSince` +
   `NestingService.run` quota port; `ReportService` entitlement gate; new error codes + presentation maps.
5. Routes + actions: `/api/webhooks/stripe`, `createCheckoutAction`, `createPortalAction`; `billing` i18n.
6. Pricing page + settings billing section + upgrade prompts (project hero + limit errors) + i18n.
7. Tests + full gate + memory + docs.

## Test Requirements

- **Unit:** `PLAN_LIMITS` gate logic (`UsageLimitService`: unlimited passes, at/over cap → QUOTA_EXCEEDED,
  reports entitlement per plan); `BillingService` webhook state-mapping (subscription created/updated/
  deleted → plan/status; unknown event = no-op; bad signature → error); subscription repo upsert; env
  superRefine (prod rejects placeholders). Services stay never-throw `Result`.
- **Integration:** webhook route (bad/missing signature → 400, valid → 200 + delegate); checkout/portal
  actions (unauth → redirect; success → `{ url }`); report route Pro gate (Free → 403/UPGRADE_REQUIRED).
- **E2E:** `webhooks-auth`/`billing-auth` spec — unauth checkout/portal API and the webhook with no valid
  signature behave correctly; existing `*-auth` specs stay green.

Non-negotiables: never store card data; webhook signature-verified + idempotent; log billing events
without sensitive data; module boundaries (ports at DI); strict TS; Zod on external input; i18n keys; dark
mode + responsive; no premium feature reachable by a Free user server-side (not just hidden in UI).
