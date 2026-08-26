# Architecture

# Automated Sheet Nesting SaaS

Version: 1.0

Status: MVP

---

> **Status: intent + as-built.** This document states the architectural rules the code
> follows. Where it once described an unbuilt target, it has been corrected in place
> (2026-08-26). The precise, verified layout of each module lives in
> [`docs/modules/`](modules/) — read that before changing a module. The source-of-truth
> order is: **code → `docs/modules/` → this document → `docs/PRD.md`**.
>
> Superseded detail (an older folder tree and schema draft) is kept in
> `docs/architecture-design.md`, which is **not** a source of truth.

---

# 1. Architecture Principles

The application follows a **modular monolith architecture**.

The MVP is deployed as a single Next.js application while keeping clear boundaries between domains so that individual modules can later become independent services if required.

The architecture prioritizes:

- Simplicity
- Maintainability
- Type safety
- Testability
- Scalability
- Separation of concerns
- Future AI integration

---

# 2. Technology Stack

## Frontend

- Next.js (App Router)
- React
- TypeScript (Strict Mode)
- Tailwind CSS
- shadcn/ui
- React Hook Form
- Zod
- next-intl
- TanStack Query — provider is mounted (`shared/components/providers/query-provider.tsx`)
  but currently unused; data flows through Server Components + Server Actions.

---

## Backend

- Next.js Route Handlers
- Server Actions (where appropriate)
- Prisma
- PostgreSQL

---

## Authentication

- Better Auth (ADR-006) — DB-backed sessions, required email verification.

---

## Payments

- Stripe

---

## File Storage

S3-compatible object storage behind a `StorageService` port (`src/server/storage`):

- `fs` driver — local development (default, no cloud credentials needed)
- `r2` — Cloudflare R2 (ADR-007)
- `s3` — any S3-compatible bucket

---

## PDF Generation

Server-side PDF generation.

---

## Nesting Engine

Initial MVP:

- Rectangle packing
- Polygon nesting (Experimental)

Future:

- AI-assisted optimization

---

# 3. High-Level Architecture

```text
                 Browser

                     │

                     ▼

          Next.js Application

 ┌──────────────────────────────────┐
 │                                  │
 │  Marketing Website               │
 │  Dashboard                       │
 │  Authentication                  │
 │  Projects                        │
 │  Upload                          │
 │  Nesting                         │
 │  Reports                         │
 │  Billing                         │
 │                                  │
 └──────────────────────────────────┘

                     │

                     ▼

              PostgreSQL

                     │

                     ▼

             Object Storage

                     │

             (Future)

                     ▼

              AI Processing
```

---

# 4. Folder Structure

```text
src/

app/          # routing ONLY — pages, route handlers, Server Actions

modules/      # business domains (vertical slices)

server/       # infrastructure: db, auth, storage, dxf, email, observability, di.ts

shared/       # reusable, business-logic-free UI + utils

config/       # validated env (env.ts / env.client.ts)

lib/          # framework-level helpers (auth-client, flags, logger)

i18n/         # next-intl request config

proxy.ts      # Next 16 middleware — request id + x-pathname; makes NO auth decision
```

---

## App

Contains routing only.

```text
app/

(auth)

dashboard

pricing

api

layout.tsx

page.tsx
```

No business logic belongs here.

---

## Modules

Each business domain owns its own code.

```text
modules/

auth/          billing/       nesting/       parts/

preferences/   projects/      reports/       uploads/
```

Each module is self-contained. Actual internal shape (see `src/modules/README.md`):

```text
modules/projects/

domain/            # pure rules and contracts — no I/O, no Prisma

repositories/      # the ONLY Prisma access

services/          # business logic, returns Result<T, DomainError>

validators/        # Zod schemas; messages are i18n keys

components/        # UI (Server Components by default)

constants/         # module constants

map-project-error.ts   # error code -> { status, key }

index.ts           # optional public barrel
```

Transports (route handlers and Server Actions) live in `src/app/`, **not** inside a
module. Modules never import other modules — cross-domain access goes through a locally
declared structural port satisfied in `src/server/di.ts`.

---

## Shared

Reusable code.

```text
shared/

components/

hooks/

utils/

constants/

types/

validators/
```

Shared must never contain business logic.

---

# 5. Domain Model

Main entities:

```text
User
 ↓
Project
 ↓
UploadedFile
 ↓
DetectedPart            (parser output, reviewable)
 ↓
ConfirmedPart           (the nestable part contract)
 ↓
NestingJob (immutable)  + NestingParameters (1 per project)
 ↓
Sheet (carries placements)
```

User-owned, project-independent: `SheetStock` (stock-format library),
`UserPreferences`, `Subscription`.

Relationships:

```text
User        1 → many  Project, SheetStock; 1 → 1 UserPreferences, Subscription
Project     1 → many  UploadedFile, ConfirmedPart, NestingJob; 1 → 1 NestingParameters
UploadedFile 1 → many DetectedPart
NestingJob  1 → many  Sheet
```

There is **no `Report` table** — a report is generated on demand from a `DONE`
`NestingJob`.

---

# 6. Request Flow

Example:

Upload DXF

↓

Validate

↓

Store File

↓

Parse DXF

↓

Create Parts

↓

Save Database

↓

Return Preview

No parsing logic belongs inside API routes.

Routes call services.

---

# 7. Module Responsibilities

## Authentication

Responsible for:

- Login
- Registration
- Sessions
- Permissions

---

## Projects

Responsible for:

- Creating projects
- Listing projects
- Project metadata

---

## Upload

Responsible for:

- File validation (extension, size, count, content sniff)
- Upload + object storage
- The `UploadedFile` row and its parse-lifecycle status

DXF parsing itself belongs to **Parts**, not here. Virus scanning is not implemented
(TODO: decide whether it is required before GA).

---

## Parts

Responsible for:

- Polygon generation
- Part editing
- Quantity management

---

## Nesting

Responsible for:

- Grouping parts
- Packing algorithm
- Utilization
- Waste calculation

---

## Reports

Responsible for:

- PDF generation
- Statistics
- Layout rendering

---

## Billing

Responsible for:

- Stripe
- Subscription state
- Usage limits

---

# 8. Database Strategy

Prisma ORM.

Schema files are split by domain under `prisma/schema/` (`auth`, `project`,
`uploaded-file`, `parts`, `nesting`, `billing`).

Main tables:

`User` · `Session` · `Account` · `Verification` · `RateLimit` (Better Auth)

`Project` · `UploadedFile` · `DetectedPart` · `ConfirmedPart`

`NestingParameters` · `NestingJob` · `Sheet` · `SheetStock`

`Subscription` · `UserPreferences`

Database rules:

- `cuid()` string primary keys
- Soft delete where appropriate (`Project.deletedAt`)
- createdAt
- updatedAt

All relations use foreign keys.

---

# 9. Services

Business logic belongs inside services.

Example:

```text
CreateProjectService

UploadFileService

ParseDXFService

GenerateNestingService

GenerateReportService

CreateCheckoutService
```

Services never depend on UI.

---

# 10. Repositories

Repositories isolate database access.

Example:

```text
ProjectRepository

PartRepository

SheetRepository

UserRepository
```

Services communicate with repositories instead of Prisma directly.

---

# 11. Validation

Every request uses Zod.

Validation occurs before business logic.

Never trust client input.

---

# 12. File Processing Pipeline

Upload

↓

Validate

↓

Store

↓

Parse

↓

Generate Polygons

↓

Persist

↓

Preview

↓

Nest

↓

Generate Report

Future parsers:

- PDF
- SVG
- STEP
- DWG
- Images

All parsers produce the same internal Part model.

---

# 13. Internal Part Contract

Every parser outputs:

```typescript
Part

id

polygon

quantity

material

thickness

rotationAllowed
```

The nesting engine only understands this format.

This allows future AI services to plug in without changing downstream modules.

---

# 14. Rendering Pipeline

Parts

↓

Nesting Result

↓

SVG Layout

↓

PDF

The PDF generator never reads DXF directly.

---

# 15. Security

Authentication required for dashboard routes.

Passwords:

- Argon2

Authentication:

- HTTP-only cookies

Authorization:

Every project belongs to one user.

Users cannot access projects owned by others.

Uploads:

- MIME validation
- Size limits
- Filename sanitization

Rate limiting:

- Authentication endpoints
- Upload endpoints
- Stripe webhooks

---

# 16. Error Handling

Every service returns typed errors.

Avoid throwing generic exceptions.

Expose user-friendly messages.

Log internal errors.

---

# 17. Logging

Application logs:

- Authentication
- Uploads
- Parsing failures
- Nesting failures
- Payment events

Never log sensitive information.

---

# 18. Background Processing

MVP:

Long-running jobs execute synchronously.

Future:

Introduce background workers for:

- Large DXF parsing
- Polygon nesting
- PDF generation
- AI extraction

Chosen runner: **Inngest** (ADR-008) — accepted as the decision, **not implemented**.
Today every path (parse, nest, PDF) runs inside the request, bounded by the env work
caps (`MAX_DXF_ENTITIES`, `MAX_NESTING_PARTS`, `MAX_ACCURATE_PARTS`).

---

# 19. Internationalization

Use next-intl.

Translations are one JSON file per locale:

```text
messages/

en.json

fr.json
```

Shipped locales: **EN + FR**. Additional locales are a roadmap item, not a current fact.

Never hardcode UI strings.

---

# 20. Testing Strategy

Unit tests

- Services
- Utilities
- Validators

Integration tests

- API routes
- Database

End-to-end

- Authentication
- Upload
- Nesting
- PDF generation

---

# 21. Future Evolution

The architecture should support extracting the following modules into independent services without changing the frontend:

- AI Processing
- PDF Recognition
- OCR
- Nesting Engine
- Reporting

The communication contract between services remains the internal Part model.

This ensures future scalability while keeping the MVP deployment simple.

---

# 22. Architecture Rules

Always follow these rules:

- Business logic belongs in services.
- API routes remain thin.
- Components never access the database.
- Components never contain business logic.
- Every module owns its own types.
- Shared code contains no business rules.
- Validate every input.
- Never use the `any` type.
- Prefer composition over inheritance.
- Favor Server Components unless client interactivity is required.
- Keep modules independent and loosely coupled.
- Design every feature with future extensibility in mind.
