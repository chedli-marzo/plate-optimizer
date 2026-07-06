# MVP Feature Map

# Automated Sheet Nesting SaaS

**Status:** MVP

**Version:** 1.2

**Last Updated:** 2026-06-30

---

## Purpose

This document breaks the MVP into independently deliverable vertical slices.

Each feature:

- Has a clear user value
- Maps directly to one or more application modules
- Can be developed and tested independently
- Has explicit dependencies
- Produces a well-defined output consumed by subsequent features

Every feature should have its own specification under:

```text
docs/features/NN-name.md
```

containing:

- Requirements
- Acceptance Criteria
- Edge Cases
- Test Cases

A feature is complete only when it satisfies the Definition of Done defined in the PRD.

---

# Core Domain Contracts

User
↓

Project
↓

UploadedFile
↓

DetectedPart
↓

ConfirmedPart
↓

NestingParameters
↓

Placement
↓

Sheet
↓

Immutable NestingResult
↓

Report

# Feature Dependency Graph

```text
FT-000 Foundation & Platform Setup
│
├── FT-010 Authentication
│     │
│     ├── FT-020 Projects
│     │     │
│     │     ├── FT-030 File Upload
│     │     │     │
│     │     │     ├── FT-040 DXF Parsing & Part Detection
│     │     │
│     │     ├── FT-050 Sheet & Cutting Constraints
│     │     │
│     │     └──────────────┐
│     │                    │
│     │                    ▼
│     │             FT-060 Nesting Engine
│     │                    │
│     │                    ▼
│     │             FT-070 Results & Visualization
│     │                    │
│     │                    ▼
│     │             FT-080 PDF Reports
│     │
│     ├── FT-090 User Settings
│     │
│     └── FT-100 Billing & Subscriptions
```

---

# Delivery Order

| ID     | Feature                      | Depends On     | Core Modules             |
| ------ | ---------------------------- | -------------- | ------------------------ |
| FT-000 | Foundation & Platform Setup  | —              | app, shared, config      |
| FT-010 | Authentication               | FT-000         | auth, users              |
| FT-020 | Projects                     | FT-010         | projects                 |
| FT-030 | File Upload                  | FT-020         | uploads                  |
| FT-040 | DXF Parsing & Part Detection | FT-030         | uploads, parts           |
| FT-050 | Sheet & Cutting Constraints  | FT-020         | nesting, settings        |
| FT-060 | Nesting Engine               | FT-040, FT-050 | nesting                  |
| FT-070 | Results & Visualization      | FT-060         | nesting, shared/geometry |
| FT-080 | PDF Reports                  | FT-070         | reports                  |
| FT-090 | User Settings                | FT-010         | settings                 |
| FT-100 | Billing & Subscriptions      | FT-010         | billing                  |

---

# FT-000 — Foundation & Platform Setup

## User Story

As a developer, I want a production-ready project structure so every future feature follows the same architecture and quality standards.

## Scope

- Next.js App Router
- TypeScript strict mode
- Prisma + PostgreSQL
- Tailwind CSS
- shadcn/ui
- next-intl wiring
- Theme provider
- Dark mode
- Shared layouts
- Shared UI components
- Environment validation
- Logging
- Error boundary
- Loading UI
- Not Found page
- Toast provider
- Global Modal Provider
- Feature Flag Provider
- Health endpoint (/api/health)
- Command Palette (optional but fine to scaffold)
- Query provider
- ESLint
- Prettier
- Husky
- CI pipeline

## Delivers

A production-ready platform that all future features build upon.

## Exit Criteria

- Project boots successfully
- Database connects
- CI passes
- Theme switching works
- i18n infrastructure is functional
- Shared providers configured

---

# FT-010 — Authentication

**Status:** R1–R11 code-complete (2026-07-03) — all gates green (146 tests + 7 e2e); the
`RateLimit` migration is applied to Neon. Pending: user commits + a live-Resend/Neon smoke
of the register/verify/reset journey. See `docs/features/01-authentication/`.

## User Story

As a fabrication engineer, I want secure authentication so my projects remain private.

## Scope

- Registration
- Login
- Logout
- Password reset
- Email verification
- Session management
- Route protection
- Profile management
- Rate limiting

## Delivers

Secure authenticated users.

## Exit Criteria

- Protected routes enforced
- Password reset works
- Sessions persist correctly

---

# FT-020 — Projects

## User Story

As a user, I want to organize my nesting work into projects.

## Scope

- Create
- Rename
- Archive
- Delete
- List
- Pagination
- Workflow status

Workflow:

```text
Draft

↓

Files Uploaded

↓

Parts Ready

↓

Nested

↓

Report Generated
```

## Delivers

Persistent project workspace.

## Exit Criteria

Projects can be created, reopened and deleted.

---

# FT-030 — File Upload

## User Story

As a user, I want to safely upload DXF files.

## Scope

**Upload path (P2 resolved):** **server-mediated** for the MVP —
`Browser → Next.js → R2`. Simpler validation, security, and debugging; no signed-URL
complexity. Validation runs server-side **before** the file is stored. Migrate to
presigned direct-to-R2 uploads later if file size/throughput demands — the
`UploadService` abstraction keeps the swap transparent.

Pipeline:

```text
Upload

↓

Validate          (server-side; reject before storing)

↓

Store             (R2, private bucket, opaque key)

↓

Create Metadata   (UploadedFile row; key + metadata only)

↓

Ready for Parsing (enqueue parse; FT-040 consumes)
```

Features:

- Multiple upload
- Size validation
- Extension validation
- MIME validation
- Secure filenames
- Object storage (Cloudflare R2)
- Upload progress

## Delivers

Validated uploaded files.

## Exit Criteria

Files are safely stored and ready for parsing.

---

# FT-040 — DXF Parsing & Part Detection

## User Story

As a user, I want the application to automatically detect my parts.

## Scope

Pipeline:

```text
DXF
↓

Raw Geometry
↓

Detected Parts
↓

User Review
↓

Confirmed Parts
↓

Nesting
```

Document these invariants:

Detected parts are generated by the parser (read-only machine output).
Confirmed parts are approved and optionally edited by the user.
Parsing never modifies confirmed parts.
User edits always take precedence.
Re-parsing regenerates detected parts only.
Nesting consumes confirmed parts exclusively.

Users can edit:

- Quantity
- Thickness
- Material
- Rotation

Each detected part includes:

- SVG preview
- Polygon
- Bounding box

## Delivers

Internal Part objects.

These become the single source of truth for nesting.

## Exit Criteria

DXF files consistently produce editable Part entities.

---

# FT-050 — Sheet & Cutting Constraints

## User Story

As a user, I want nesting to respect my machine and material constraints.

## Scope

Sheet:

- Width
- Height
- Thickness
- Material
- Price

Constraints:

- Kerf
- Minimum spacing
- Edge margin
- Rotation

Validation:

- Zod
- Server validation

## Delivers

Validated Nesting Parameters.

## Exit Criteria

Users can configure all required nesting parameters.

---

# FT-060 — Nesting Engine

## User Story

As a user, I want optimized layouts with minimal material waste.

## Scope

Strategies:

- Fast (Rectangle)
- Accurate (Polygon)

Pipeline:

```text
Parts

↓

Group

↓

Optimize

↓

Generate Placements

↓

Generate Sheets

↓

Calculate Metrics

↓

Persist Nesting Result
```

Core domain object:

```text
NestingResult

├── Sheets

├── Placements

├── Metrics

└── Metadata
```

NestingResult is immutable. Any change to parts or nesting parameters creates a new result rather than modifying an existing one.
Downstream modules consume only this object.

## Delivers

Persisted NestingResult.

## Exit Criteria

Layouts generate successfully for supported inputs and multiple sheets.

---

# FT-070 — Results & Visualization

## User Story

As a user, I want to review nesting quality before exporting.

## Scope

Display:

- Sheet layouts
- Utilization
- Waste
- Weight
- Cost

Render:

- SVG
- Zoom
- Pan
- Sheet navigation

**Cost (P3 resolved):** the user enters **cost per sheet** (FT-050); cost is computed
as `total sheets × cost per sheet`. No external catalog/price table in the MVP.

**Weight (P3b resolved):** weight = part area × thickness × **density**, where density
is **user-editable with sensible per-material defaults**. No external material catalog
needed; a future material library can supply default densities.

Metrics are derived exclusively from the persisted NestingResult.

The nesting algorithm is never rerun during visualization.

## Delivers

Interactive review interface.

## Exit Criteria

Users can inspect all generated sheets and metrics.

---

# FT-080 — PDF Reports

## User Story

As a user, I want a printable cutting report.

## Scope

Generate:

- Project summary
- Sheet layouts
- Material summary
- Cost summary
- Utilization

PDF generation uses the stored SVG layouts.

DXF files are never reprocessed.

## Delivers

Professional downloadable PDF.

## Exit Criteria

Generated reports match on-screen layouts.

---

# FT-090 — User Settings

## User Story

As a user, I want my preferences remembered.

## Scope

Store:

- Theme
- Language
- Default kerf
- Default spacing
- Default edge margin
- Preferred units

Future versions may add saved stock profiles.

## Delivers

Persistent user preferences.

## Exit Criteria

Preferences persist across sessions.

---

# FT-100 — Billing & Subscriptions

## User Story

As a customer, I want to subscribe and manage my plan.

## Scope

- Stripe Checkout
- Customer Portal
- Subscription sync
- Webhooks
- Usage limits
- Pricing page

**Plans (P1 resolved) — Free + single Pro plan for the MVP:**

```text
Free
  3 projects
  10 nesting runs / month
  DXF only

Pro (€19–29 / month)
  Unlimited projects
  Unlimited nesting
  PDF reports
  Priority processing
```

- `Subscription.plan` enum is `FREE | PRO` for the MVP (BUSINESS deferred).
- Tier numbers are config-driven (typed feature-flag / plan config, ADR-009) so they
  can change without code changes; refine after user feedback.
- Limits are enforced by `UsageLimitService`.

**Trial (P4 resolved):** **no free trial in the MVP.** Users get the Free plan by
default; upgrading unlocks Pro limits immediately. Trial support can be added later
without changing the billing architecture.

## Delivers

Subscription management and usage enforcement.

## Exit Criteria

Subscription status controls access to premium features.

---

# Cross-Cutting Requirements

Every feature must include:

- Responsive design
- Dark mode
- Accessibility
- Translation keys
- Loading states
- Empty states
- Error handling
- Logging
- Authorization
- Validation
- Unit tests where appropriate

These are **not** optional and are never deferred.

---

# Out of Scope (MVP)

The following features are intentionally excluded:

- PDF parsing
- DWG support
- STEP support
- Image recognition
- AI-assisted drawing extraction
- CNC output
- ERP integration
- Inventory management
- Offcut management
- Team collaboration
- Advanced analytics
- Native mobile applications

These features belong to future roadmap versions.

---

# Definition of Feature Completion

A feature is complete only when it satisfies docs/definition-of-done.md
