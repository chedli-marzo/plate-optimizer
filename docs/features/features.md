# Features — Status Overview

> Single-page status of every feature. Source of truth for what's shipped vs. planned.
> Last updated: 2026-08-11. Detailed specs live in the numbered folders under `docs/features/`.

**Legend:** ✅ Implemented (merged to `develop`, live) · 🚧 Partial · ⬜ Not implemented

---

## ✅ Implemented

| #      | Feature                         | Summary                                                                                                                                                                                                        |
| ------ | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FT-000 | **Foundation**                  | Next.js 16 App Router, TypeScript (strict), Prisma 7 + PostgreSQL (Neon), Tailwind v4 + shadcn/ui, layered architecture with ESLint boundaries, typed env, logging, feature flags, EN/FR i18n, test tooling.   |
| FT-010 | **Authentication**              | Better Auth: register + login, required email verification, password reset, transactional email (Brevo), rate-limiting, DB-backed sessions, route protection, profile management.                              |
| FT-020 | **Projects**                    | Create / list / rename projects, project detail workspace, status pipeline (Draft → Files uploaded → Parts ready → Nested → Report generated).                                                                 |
| FT-030 | **File Upload**                 | DXF upload with MIME / extension / size validation, cloud storage (R2 / S3), per-project file management.                                                                                                      |
| FT-040 | **DXF Parsing**                 | Parse DXF files, detect closed parts, review + confirm detected parts before nesting.                                                                                                                          |
| FT-120 | **Universal Shape Support**     | Detect any DXF outline: ellipses + non-rational splines, loose LINE/ARC segments stitched into parts, polyline bulge arcs. Non-geometric kinds warn; holes/rational splines deferred with clear warnings.      |
| FT-050 | **Sheet & Cutting Constraints** | Per-project stock sheet dimensions + cutting rules that drive nesting.                                                                                                                                         |
| FT-060 | **Nesting Engine**              | Skyline bottom-left rectangular bin-packing (FFD ordering, first-fit across sheets, 0/90 rotation); computes sheet count, utilization (true polygon area), waste, and weight.                                  |
| FT-070 | **Results & Visualization**     | Server-rendered SVG sheet layouts with a custom pan/zoom viewer; quick metrics on the project.                                                                                                                 |
| FT-080 | **PDF Reports**                 | Vector PDF report (react-pdf) streamed from an API route, reusing shared layout geometry.                                                                                                                      |
| FT-090 | **User Settings & Redesign**    | User preferences (defaults + units), app shell (sidebar/header, breadcrumbs, theme + language switchers), dashboard/project redesign with collapsible section cards.                                           |
| FT-100 | **Billing & Subscriptions**     | Stripe checkout, billing portal, webhook; Free / Pro plans; usage quotas (Free = 3 projects / 10 runs); reports gated to Pro.                                                                                  |
| FT-110 | **Marketing Website**           | SEO-optimized landing, pricing, FAQ, sample-report, blog scaffold; full metadata / OpenGraph / JSON-LD / sitemap / robots / manifest; analytics; synthesized visuals.                                          |
| FT-160 | **Multiple Sheet Formats**      | User-owned stock-format library (CRUD in settings); the engine packs the parts on every matching format and auto-picks the cheapest (cost → sheets → utilization), with a comparison table marking the winner. |
| FT-170 | **True-Shape Nesting**          | ACCURATE mode: a deterministic raster true-shape packer that interlocks concave/round parts by their outline (FAST bbox stays the default). Pro-only; benchmark-proven (concave corpus 7 → 4 sheets).          |

**Cross-cutting (done):** EN/FR internationalization, dark-first theming, responsive + WCAG-AA, 900+ unit/component tests (Vitest) + Playwright E2E, engineering-standards docs (`docs/dev-guidline/`).

---

## 🚧 Partial

| Feature                  | State                                                                              | Remaining                                                                                                   |
| ------------------------ | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **Cost computation**     | Weight + sheet count computed; cost shows **"Not computed"**                       | Define pricing model (per-kg / per-sheet / cut-length), rate source, compute + surface in project & report. |
| **Reports section (UI)** | PDF generation works via API; the dashboard **Reports** area is labeled **"Soon"** | List + download generated reports (Pro-gated), wire to existing generation.                                 |

---

## ⬜ Not implemented

| Feature                            | Notes                                                                                                                                                                                                                        | Phase |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| **Legal pages** (Privacy / Terms)  | Footer links render as "Soon". Needed before charging customers.                                                                                                                                                             | 3     |
| **Real screenshots / demo assets** | Marketing uses synthesized visuals behind a swap seam (`_config/media.ts`).                                                                                                                                                  | 3     |
| **Observability**                  | Error tracking + Speed Insights / analytics review in prod.                                                                                                                                                                  | 3     |
| **Mixed formats in one run**       | FT-160 picks one best format per run; nesting big parts on big sheets + the remainder on smaller formats (Option B) is still future: [nesting-optimization-analysis.md](06-nesting-engine/nesting-optimization-analysis.md). | 4     |
| **Interactive demo viewer**        | Live upload→nest demo on the landing page.                                                                                                                                                                                   | 4     |
| **Free SEO-tool pages**            | ~10 standalone tool/calculator pages for organic acquisition.                                                                                                                                                                | 4     |
| **Blog content**                   | Index scaffolded; no articles written.                                                                                                                                                                                       | 4     |
| **Onboarding / empty-states**      | First-run guidance, sample project.                                                                                                                                                                                          | 4     |

---

## Launch phases

- **Phase 1 — ship built features + deploy + smoke** ✅ _(complete — app is live)_
- **Phase 2 — cost computation + finish Reports** 🚧 _(next)_
- **Phase 3 — legal pages, real assets, observability** ⬜
- **Phase 4 — growth: demo viewer, SEO tools, blog, onboarding** ⬜
