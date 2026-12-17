# Case Study — Automated Sheet Nesting SaaS

**A production-grade SaaS for steel fabricators, designed and built solo.**
From empty repository to feature-complete product: authentication, CAD file parsing, a nesting
optimizer, an interactive layout viewer, PDF reporting, Stripe subscriptions, and a marketing site.

|              |                                                                                                    |
| ------------ | -------------------------------------------------------------------------------------------------- |
| **Role**     | Sole architect, engineer, and designer                                                             |
| **Timeline** | 30 Jun 2026 → 13 Jul 2026 for the full MVP (11 shipped feature slices), hardening through Aug 2026 |
| **Type**     | Multi-tenant B2B SaaS, subscription billing                                                        |
| **Stack**    | Next.js 16 · React 19 · TypeScript (strict) · PostgreSQL · Stripe · Vercel                         |
| **Status**   | Feature-complete, pre-launch                                                                       |

---

## The Problem

Steel fabrication shops cut parts out of large raw metal plates. Before anything gets cut, an
engineer has to decide how to arrange every part on every plate — a puzzle called _nesting_.

Get it right and you buy fewer plates. Get it wrong and the difference goes straight into the
scrap bin.

Today, in small and mid-sized shops, this is done by hand:

- **It's slow.** An engineer spends 30–90 minutes dragging shapes around a CAD screen for a single
  job, and repeats that work for every new order.
- **It's expensive.** Raw material is the single largest line item in a fabrication quote. Every
  point of wasted plate is margin gone.
- **The alternative doesn't fit them.** Professional nesting software exists, but it is priced and
  built for large manufacturers — five figures a seat, weeks of training, features a 12-person
  workshop will never touch.
- **It's error-prone.** Cut width, spacing between parts, and edge margins all have to be
  accounted for manually. Miss one and the plate is scrap.

So the smaller shops — the majority of the market — keep doing it by hand, and keep paying for it
in material.

**The opportunity:** the 20% of the capability that delivers 80% of the savings, at a price a
small shop approves without a purchase committee.

---

## The Solution

A web application that turns a CAD drawing into an optimized cutting plan and a shop-floor-ready
PDF, in about a minute. No installation, no training day.

### What a user actually does

1. **Creates a project** for the job.
2. **Uploads their CAD drawings** (DXF — the format every CAD package exports).
3. **Reviews the parts the app found.** Every closed outline in the drawing is detected
   automatically, previewed on screen, and the engineer just types in how many of each they need.
4. **Enters the plate details** — size, thickness, material, and the cutting constraints their
   machine needs: cut width, gap between parts, edge margin, and whether parts may be rotated.
5. **Presses "Generate".** The optimizer arranges every part across as few plates as possible.
6. **Reviews the result** in an interactive layout view — pan, zoom, flip between plates — with
   material utilization, waste percentage, plate count, estimated weight, and estimated cost.
7. **Downloads the PDF report** and hands it to the shop floor. Projects stay saved, so the same
   job can be reopened and re-run months later.

### What makes it defensible, not just a demo

- **Real geometry, not rectangles on screen.** Arcs, circles, and polylines from the drawing are
  converted into true outlines; utilization and weight are computed from actual part area, not
  bounding boxes.
- **The machine's constraints are respected.** Cut width and part spacing expand each part;
  edge margin shrinks the usable plate. What the report shows is what the table can cut.
- **Every run is reproducible.** A finished nesting job stores an immutable snapshot of the parts,
  parameters, and algorithm version that produced it. Re-running never overwrites history — a
  result printed in March still renders identically in December. This matters when a customer
  disputes a quote.
- **Built to grow into the next algorithm.** The optimizer sits behind a strategy interface, so a
  slower, higher-accuracy shape-fitting engine can be added later as a paid tier without touching
  the rest of the product.

### Also shipped, because a SaaS is more than its core feature

- Email/password accounts with verified email, password reset, and rate-limited login
- Project workspace with lifecycle status, filtering, and pagination
- Secure file uploads to object storage with type, size, and content validation
- User preferences: units, default plate settings, dark mode, English + French throughout
- **Stripe subscriptions** — hosted checkout, customer portal, verified webhooks, and a Free tier
  with enforced quotas (project count, monthly runs, PDF export gated to paid)
- **Marketing site** — landing page, pricing, FAQ, sample report, blog scaffold, with full SEO
  (sitemap, robots, social cards, structured data) and analytics

---

## The Business Result

The product is feature-complete and pre-launch, so the honest numbers here are **delivery**
numbers — what one engineer produced, how fast, and at what quality level.

| Outcome                                   | Number                                                                                                                              |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **Empty repo → feature-complete MVP**     | **14 days**                                                                                                                         |
| Shippable feature slices delivered        | **11** (foundation, auth, projects, uploads, CAD parsing, constraints, optimizer, visualization, PDF, settings, billing, marketing) |
| Automated tests, all green                | **907 unit + integration**, **24 end-to-end**                                                                                       |
| Production TypeScript                     | ~58,000 lines across 448 files, strict mode, zero `any`                                                                             |
| Database migrations                       | 11, all versioned and reviewed                                                                                                      |
| Written specification & architecture docs | 96 documents (~24,500 lines) authored _before_ the code                                                                             |
| Languages supported from day one          | 2 (EN/FR), no hardcoded user-facing text                                                                                            |
| Commits                                   | 250, each one reviewable                                                                                                            |

**What that buys a client:**

- **Speed to market without the usual debt.** Two weeks to a product a fabrication shop could pay
  for — and the test suite, migrations, and specs to prove it wasn't cut corners.
- **A codebase a team can inherit.** Strict module boundaries (business logic, database access,
  UI, and validation each live in one place, enforced by tooling) mean the second engineer is
  productive in days, not months.
- **Third-party risk isolated.** Payments, storage, email, and CAD parsing each sit behind a
  single adapter. Swapping Stripe for a regional processor, or the parser for a stronger one, is a
  contained change — not a rewrite.
- **Ready to charge on day one.** Billing, plan limits, and upgrade paths are built in, not
  deferred to "after we get users".

---

## How the work was run

Every feature followed the same loop, and this is the loop I would run on a client engagement:

1. **Specification first** — a written requirements doc per feature, with acceptance criteria and
   edge cases, approved before any code.
2. **Explicit decisions** — architecture choices recorded with their trade-offs (13 decision
   records), so nobody re-litigates them in six months.
3. **Vertical slices** — each feature ships end to end (database → business logic → API → UI →
   translations → tests) and is independently demoable.
4. **A quality gate that has to be green** — type check, lint, formatting, full test suite,
   production build, end-to-end tests. Every slice.
5. **Docs updated with the code**, never after.

---

## Visuals

> Add these before sharing:
>
> - [ ] Screenshot — project dashboard
> - [ ] Screenshot — detected parts with quantities
> - [ ] Screenshot — nesting result: layout viewer + utilization metrics _(the money shot)_
> - [ ] Screenshot — generated PDF report
> - [ ] Screenshot — pricing page / marketing landing page
> - [ ] Loom walkthrough (3–4 min): upload → detect → configure → nest → PDF
> - [ ] Live link / demo credentials

---

## Want something like this built?

I take a product from problem statement to a deployed, billing-enabled, tested SaaS — architecture,
implementation, and interface — and hand over a codebase your own team can pick up.

**Best fit:** B2B and vertical SaaS, technical or engineering-heavy domains, founders who need a
real v1 rather than a prototype.

**Contact:** chedli.marzougui.pt@gmail.com
