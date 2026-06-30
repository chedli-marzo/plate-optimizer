# Architecture

# Automated Sheet Nesting SaaS

Version: 1.0

Status: MVP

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
- TanStack Query
- next-intl

---

## Backend

- Next.js Route Handlers
- Server Actions (where appropriate)
- Prisma
- PostgreSQL

---

## Authentication

- Better Auth (preferred)

Alternative:

- Clerk

---

## Payments

- Stripe

---

## File Storage

Object Storage

Examples:

- Cloudflare R2
- AWS S3
- Supabase Storage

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

app/

modules/

shared/

lib/

types/

config/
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

auth/

billing/

projects/

uploads/

parts/

nesting/

reports/

users/
```

Each module is self-contained.

Example:

```text
modules/projects/

components/

server/

services/

repositories/

validators/

types/

hooks/

utils/
```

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

Uploaded Files

↓

Parts

↓

Sheets

↓

Nesting Result

↓

Report
```

Relationships:

```text
User

1

↓

Many Projects

↓

Many Files

↓

Many Parts

↓

Many Sheets

↓

One Report
```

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

- File validation
- Upload
- Storage
- Virus checks
- DXF parsing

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

Main tables:

User

Project

UploadedFile

Part

Sheet

NestingJob

Report

Subscription

Settings

Database rules:

- UUID primary keys
- Soft delete where appropriate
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

Possible tools:

- Trigger.dev
- Inngest

---

# 19. Internationalization

Use next-intl.

Translations stored under:

```text
messages/

en/

fr/

es/

pt/

ar/
```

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
