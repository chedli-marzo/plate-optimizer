# FT-110 — Marketing Website & Landing Page

Status: 🎉 **COMPLETE 2026-07-13** — branch `feat/ft-110-landing-page`, **based on `feat/ft-100-billing`**
(stacks on the FT-090 shell + FT-100 billing config; **merge order 090 → 100 → 110**). Committed per
chunk, **not pushed** (user reviews then pushes/PRs). Full gate green: typecheck / lint / format / test
**907** (+70) / build / e2e **24** (+4). Follows **ADR-012** (module boundaries) and the coding standards
(Server Components by default, semantic tokens, i18n keys, dark-first). The marketing pages do no
per-request auth/DB work; they are server-rendered-on-demand rather than prerendered only because the
whole app reads a cookie-based locale (existing i18n architecture — see as-built).

The original product spec (headlines, section copy, FAQ, feature list) is preserved verbatim in the
**Appendix** below; this top section is the engineering plan.

## As-built notes (deviations from plan)

- **App-layer colocation, no `modules/marketing`.** Everything lives under `src/app/(marketing)/`
  (`_config/` + `_components/`). Marketing has no business logic/DB/services and must import cross-module
  constants (`AUTH_ROUTES`, billing `PLAN_LIMITS`/`PRO_PRICE`), which `eslint-plugin-boundaries` forbids
  between modules — so it follows the FT-090 shell precedent (app layer, not a module).
- **Not prerendered (SSG) — dynamic.** `getLocale()` reads a cookie, so every route (incl. marketing) is
  server-rendered-on-demand. Consistent with the existing cookie-based i18n (no `[locale]` segment). The
  pages are still cache-friendly and do zero auth/DB work; true SSG would require URL-based i18n (deferred).
- **Header is always-translucent** (`backdrop-blur`), not scroll-reactive — avoids a client scroll
  listener (zero extra JS). Mobile nav is a small client disclosure leaf.
- **Visuals = synthesized in-page (decision 1).** Hero + sample-report visuals are inline SVG/HTML using
  the tokens, wrapped in `MediaSlot` — drop a PNG path into `SCREENSHOTS` (`_config/media.ts`) to swap in
  a real screenshot later. No fabricated logos/testimonials/ratings.
- **Deferred (decision 2):** the interactive demo viewer (spec §6) and the 10 free SEO tool pages
  (spec §Free SEO Tools). The "View Demo" CTA points at the sample-report page instead.
- **OG image + favicon** are generated on-brand via `next/og` (single-language English copy — the
  file-convention image isn't locale-negotiated).
- **Footer legal (Privacy/Terms)** render as muted "Soon" labels, not dead `#` links — no fake legal copy.
  Contact is a real `mailto:`; LinkedIn/GitHub glyphs are inlined SVG (lucide v1.x dropped brand icons).
- **Pro price €24 from `PRO_PRICE`** (decision 3), overriding the spec's stale €29. Free limits (3/10)
  come from `PLAN_LIMITS`. A unit test guards both against drift.
- **Analytics = `@vercel/analytics`** (decision 2): `<Analytics/>` for page views + `track()` on the
  hero/pricing/final/nav CTAs via a `TrackedCta` client leaf.

## Locked decisions (AskUserQuestion, 2026-07-13)

1. **Visuals = Both.** No real screenshots exist and they can't be captured reliably in this environment.
   Build the hero/feature/gallery visuals as **synthesized in-page product UI** (real HTML + inline SVG
   using the actual design tokens — the Linear/Vercel approach: static, themeable in dark+light,
   deterministic, zero external-asset risk), **structured as swappable `next/image` slots** so real PNGs
   dropped into `public/marketing/` later replace them with a one-line change. No CLS: every slot has
   fixed intrinsic dimensions.
2. **Extras = Analytics only.** Ship analytics now via **`@vercel/analytics`** (we deploy on Vercel;
   privacy-friendly, cookieless, no consent banner). **Deferred** (spec marks them optional/future):
   the interactive read-only demo viewer (Section 6) and the 10 free SEO tool pages. Noted honestly in
   the doc + UI (no dead "Demo" links — the secondary CTA points at the sample-report page, not a demo).
3. **Pro price = €24/mo from `PRO_PRICE` config** (billing single source of truth), **not** the spec's
   stale €29. Free-tier limits (3 projects / 10 runs) read from `PLAN_LIMITS`. The pricing section imports
   both from `@/modules/billing/config/plans` (client-safe leaf, no server-only). One number, one place.
4. **Branch stacks on `feat/ft-100-billing`** so the pricing section imports the billing config directly
   (DRY) instead of duplicating price/limits.

## Architecture

- **Route group `(marketing)`** with its own `layout.tsx` (marketing header + footer, NOT the dashboard
  shell, NOT auth-guarded). Route groups don't affect the URL, so `(marketing)/page.tsx` **is** `/`. The
  existing empty `src/app/page.tsx` is deleted and replaced by `(marketing)/page.tsx`. Marketing routes:
  `/` (landing), `/pricing`, `/faq`, `/blog`, `/sample-report`. `/login` + `/register` stay in `(auth)`.
- **App-layer colocation (not a module).** Marketing is pure presentation — no business logic, DB,
  services, or repositories — and it must reference cross-module constants (`AUTH_ROUTES`, billing
  `PLAN_LIMITS`/`PRO_PRICE`). `eslint-plugin-boundaries` (ADR-012) forbids one module importing another,
  which is exactly why the FT-090 shell lives in the app layer (`_shell`), not a module. So marketing
  follows that precedent: everything lives under `src/app/(marketing)/` — `_config/` (typed, i18n-keyed
  content: nav items, feature list, workflow steps, benefits, industries, FAQ entries, blog post index —
  keys not text) and `_components/` (section components `Hero`, `TrustedBy`, `Workflow`,
  `ProblemSolution`, `Features`, `Benefits`, `PricingSection`, `Faq`, `FinalCta`; the synthesized-visual
  components; `MarketingHeader`/`MarketingFooter`; client leaves `MobileNav` + analytics `TrackedCta`).
  No `src/modules/marketing` is created (it would be an empty shell with no service/repo layer — YAGNI).
  The pricing section is the ONLY consumer of external config (billing `PLAN_LIMITS`/`PRO_PRICE`).
- **Header**: sticky, transparent over hero → solid on scroll (CSS-only via a sentinel + `sticky`; the
  scroll-color change uses a tiny client component OR pure CSS `backdrop-blur` always-on to avoid JS —
  chosen at build time, favor zero-JS). Mobile nav = client `<Sheet>`-style drawer (needs JS) OR a pure
  CSS `<details>` disclosure to stay zero-JS; favor `<details>`.
- **FAQ** = native `<details>`/`<summary>` (repo precedent: `section-card.tsx`) → zero client JS,
  accessible, SSG-friendly.
- **SEO scaffold** (all new, none exist today): per-route `metadata` (title/description/keywords/canonical/
  OpenGraph/Twitter), `app/sitemap.ts`, `app/robots.ts`, `app/manifest.ts`, `app/opengraph-image.tsx`
  (ImageResponse, generated on-brand), `app/icon.tsx` (favicon via ImageResponse), and inline JSON-LD
  (`SoftwareApplication` + `Organization` on `/`, `BreadcrumbList` on sub-pages, `FAQPage` on `/faq`).
  Canonical/OG URLs derive from a `SITE_URL` env (default the Vercel production URL / localhost) — added
  to `src/config/env.ts` with a safe default (the STORAGE/Brevo convention, no NODE_ENV hard-fail).
- **i18n**: new `marketing` namespace in `messages/en.json` + `messages/fr.json`. All copy via
  `getTranslations("marketing")` (server). Content config holds **keys**, not text.
- **Analytics**: `<Analytics/>` from `@vercel/analytics/next` mounted in the `(marketing)` layout (page
  views); `track()` on key CTAs (hero primary/secondary, pricing Free/Pro, nav Get-Started) via a thin
  client `TrackedCta` leaf. No PII. In dev/test the component is inert.
- **Performance/CLS**: Server Components everywhere except the few interactive leaves; every image/visual
  slot has explicit width/height; fonts already `next/font` (no layout shift); no client data fetching.

## Chunks (commit per chunk)

1. **Docs + branch** (this doc; branch already cut off FT-100).
2. **Scaffold**: `(marketing)` route group + `layout.tsx` (header/footer shells), delete old
   `app/page.tsx`, marketing module skeleton (`config/` typed content with i18n keys, barrel), add
   `marketing` i18n namespace to en/fr, `SITE_URL` env var. Placeholder page renders.
3. **SEO scaffold**: root/route `metadata`, `sitemap.ts`, `robots.ts`, `manifest.ts`, `opengraph-image`,
   `icon`, JSON-LD components.
4. **Landing sections**: Hero (+ synthesized product-UI visual + swappable image slot), TrustedBy,
   Workflow, ProblemSolution, Features, Benefits, FinalCta. Header sticky/mobile-nav wired.
5. **Pricing + FAQ + sample-report + blog index**: `PricingSection` (from billing config), `Faq`
   (`<details>`), `/pricing`, `/faq`, `/sample-report` (synthesized report preview + link to real report
   flow behind auth), `/blog` index scaffold (typed post list, "coming soon" state).
6. **Analytics**: `@vercel/analytics` dep, `<Analytics/>` in layout, `TrackedCta` on key CTAs.
7. **Tests + full gate**: content-config + metadata + sitemap/robots unit tests, marketing route render
   tests (headings/links/landmarks present, CTAs point to `/register`+`/login`), e2e smoke
   (`marketing.spec.ts`: `/` renders, nav links resolve, no auth required). Full gate:
   typecheck / lint / format / test / build / e2e.
8. **Docs + memory**: flip this doc COMPLETE with as-built notes; write `ft-110-progress.md` + MEMORY.md
   pointer.

## Test Requirements

- **Unit:** content config is well-formed (every FAQ/feature/nav entry has an i18n key + valid href;
  internal CTA hrefs resolve to `AUTH_ROUTES`/marketing routes, no `#`-dead links); `sitemap.ts` returns
  every public marketing route with absolute URLs; `robots.ts` allows crawl + points at the sitemap;
  pricing reads `PRO_PRICE`/`PLAN_LIMITS` (renders €24, 3 projects, 10 runs — guards the price-drift
  decision). Marketing components render with i18n keys resolved (no raw `marketing.*` leaking).
- **Integration:** `/` and `/pricing` render as Server Components with landmarks (`<main>`, `<nav>`,
  `<footer>`), an `<h1>`, and the primary CTA linking to `/register`; FAQ `<details>` present and
  labelled; JSON-LD script present + valid JSON with the right `@type`.
- **E2E:** `marketing.spec.ts` — anonymous visitor loads `/` (no redirect to login), sees the hero + CTA,
  nav links to `/pricing` + `/faq` resolve 200, "Start Free" routes to `/register`; existing `*-auth`
  specs stay green (marketing routes are public, dashboard stays guarded).

Non-negotiables: fully static (no auth/DB on marketing routes); Server Components by default; semantic
tokens (dark + light); mobile-first responsive; i18n keys (no hardcoded copy); no CLS (fixed media
dimensions); accessible (landmarks, one h1, keyboard, visible focus, alt text, ≥4.5 contrast); no dead
links; pricing single-sourced from billing config; no new heavy deps beyond `@vercel/analytics`.

---

# Appendix — Original Spec (source of truth for copy)

# FT-110 — Marketing Website & Landing Page

## Status

Planned

---

# User Story

As a manufacturing engineer, estimator, fabrication shop owner, or CAD designer,

I want to immediately understand what this application does, why it is valuable, and how it can help me produce more accurate quotations,

so that I create an account and start using the platform.

---

# Goals

The landing page should:

- Clearly communicate the product value within 5 seconds.
- Be optimized for SEO.
- Be optimized for conversion.
- Showcase the product using real screenshots.
- Explain the complete workflow.
- Build trust.
- Encourage sign-up.
- Rank for manufacturing-related search terms.
- Load extremely fast.
- Follow the existing design system (shadcn/ui + Tailwind).
- Be fully responsive.
- Require almost zero JavaScript for static content.

---

# Product Positioning

This product is NOT a CAD application. NOT a CAM application. NOT a G-Code generator.

It is a manufacturing estimation and nesting platform.

Core message: **DXF → Optimized Nesting → Material Metrics → Professional Reports.**
Help customers quote jobs faster and with greater confidence.

---

# SEO Requirements

Page Title: DXF Nesting Software for Laser Cutting & Sheet Metal Estimation

Meta Description: Optimize DXF sheet layouts, calculate material utilization, estimate project costs, and generate professional PDF reports for manufacturing quotations.

Keywords: DXF nesting software, Sheet nesting, Laser cutting software, Material utilization, Manufacturing estimation, CNC nesting, Sheet layout optimization, DXF optimizer, Nesting software, Fabrication quoting.

OpenGraph · Twitter Card · Structured Data (SoftwareApplication, Organization, Breadcrumb) · Canonical URL · Sitemap · Robots.

---

# Navigation

Logo · Features · Pricing · Blog · FAQ · Login · Get Started. Sticky on scroll, transparent over hero, solid after scrolling. Mobile navigation required.

---

# Section 1 — Hero

Headline: **Quote Laser Cutting Jobs in Minutes, Not Hours.**

Subheadline: Upload DXF files, optimize sheet layouts, calculate material costs, and generate professional PDF reports—all from your browser.

Primary CTA: Start Nesting for Free. Secondary CTA: View Sample Report.

Hero visual: two-column — left raw DXF preview, right finished nesting report. Visible metrics example: Utilization 48.8%, Waste 51.2%, Weight 3.38 kg, Material Cost €182.45; PDF preview; sheet layout preview; project summary.

---

# Section 2 — Trusted By

Headline: Built for Modern Manufacturing. Subtitle: Perfect for. Grid: Laser Cutting, Sheet Metal Fabrication, CNC Routing, Waterjet Cutting, Engineering Consultants, Manufacturing Estimators. Monochrome icons.

---

# Section 3 — Workflow

Headline: From DXF to Customer Quote. Four cards: (1) Upload DXF, (2) Review Parts, (3) Optimize Layout, (4) Download Report.

---

# Section 4 — Problem / Solution

Problem: Manual nesting · Guessing material usage · Inaccurate quotations · Material waste · Hours spent preparing reports.
Solution: Automatic nesting · Deterministic geometry · Accurate utilization · Cost calculations · Professional reports. Highlight measurable business value.

---

# Section 5 — Features

DXF Parsing (upload without modifying originals) · Automatic Part Detection (polygons + circles) · Precision Nesting (kerf, margin, rotation, sheet size, part spacing) · Cost Calculation (material cost, weight, waste, utilization) · Interactive Viewer (pan, zoom, inspect, multiple sheets) · Professional Reports (PDF, material summaries, visual layouts, statistics) · Browser Based (no installation) · Deterministic Geometry (screen and PDF always match).

---

# Section 6 — Interactive Demo

Optional for MVP. Read-only viewer (zoom, pan, switch sheets), no login/editing/uploads. **[Deferred — see locked decision 2.]**

---

# Section 7 — Screenshots

Real application screenshots, order: Dashboard → Project → DXF Detection → Parts Confirmation → Nested Viewer → PDF Report. Clickable lightbox. **[Delivered as synthesized in-page visuals + swappable image slots — decision 1.]**

---

# Section 8 — Benefits

Save hours preparing quotations · Reduce expensive material waste · Win more bids · Professional client reports · Accurate material costing · Browser-based workflow.

---

# Section 9 — Pricing

Free: 3 Projects · 10 Nesting Runs / month · Interactive Viewer · DXF Upload · Basic Reports. CTA: Create Free Account.

Pro: €29 / month **[as-built: €24/mo from `PRO_PRICE` config — decision 3]** · Unlimited Projects · Unlimited Nesting · PDF Reports · Cost Calculation · Weight Calculation · Priority Processing · Future AI Optimization. CTA: Upgrade to Pro. Highlight this plan.

---

# Section 10 — FAQ

Are my DXF files secure? (private storage, authenticated access, no public URLs) · Do I need to install software? (no, browser) · Does this generate G-Code? (no, layouts + reports) · Can I upload multiple DXF files? (yes) · Which DXF versions are supported? (document supported) · Can I share reports? (yes, download PDF).

---

# Section 11 — Final CTA

Headline: Ready to Quote Faster? Text: Stop estimating by eye. Generate accurate layouts and professional reports in minutes. Buttons: Start Free · View Demo **[→ View Sample Report, demo deferred]**.

---

# Footer

Logo · Navigation (Features, Pricing, Blog, FAQ) · Privacy · Terms · Contact · LinkedIn · GitHub · Copyright.

---

# Blog

Blog infrastructure, static pages, ISR optional. Initial article titles: How to Calculate Material Utilization; How to Reduce Sheet Waste; Laser Cutting Quote Guide; Understanding Kerf; DXF Nesting Explained; Best DXF Nesting Software; Manufacturing Cost Estimation; How to Optimize Sheet Layouts. **[Index scaffolded; content out of scope.]**

---

# Free SEO Tools

Dedicated landing pages (future): DXF Viewer, SVG Viewer, Material Weight Calculator, Steel Weight Calculator, Aluminium Weight Calculator, Kerf Calculator, Material Cost Calculator, Sheet Yield Calculator, Polygon Area Calculator, DXF Validator. **[Deferred — decision 2.]**

---

# Accessibility

WCAG AA · keyboard navigation · visible focus · ARIA labels · semantic HTML · alt text · accessible forms · contrast ≥4.5.

---

# Responsive Design

Breakpoints Mobile / Tablet / Desktop / Large Desktop. Hero stacks vertically on mobile; cards single-column; navigation becomes drawer; screenshots become carousel.

---

# Analytics

Track: landing page views · CTA clicks · pricing clicks · blog visits · sample report downloads · signup conversion. **[Via `@vercel/analytics` — decision 2.]**

---

# Out of Scope

Authentication · Dashboard · Project management · DXF processing · PDF generation · Billing · Payments · Blog content implementation · SEO article writing. (Separate features.)

---

# Acceptance Criteria

- Fully static landing page
- SEO optimized
- Responsive across all devices
- Uses real product screenshots **[synthesized + swappable slots]**
- Lighthouse ≥95 Performance / 100 SEO / 100 Accessibility
- Navigation with sticky header
- Pricing section implemented
- FAQ implemented
- Blog index page scaffolded
- CTA links correctly route to authentication
- Sample report page available
- Clean, modern UI consistent with shadcn/ui
- No layout shift during loading
- Optimized images using next/image
- Metadata configured
- OpenGraph and Twitter cards configured
- Structured data implemented
- Ready for future blog expansion
