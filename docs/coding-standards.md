# Coding Standards

Version: 1.0

These standards apply to every module, component, API route, service and utility in the project.

The goal is to produce production-ready, maintainable, scalable, secure and testable software.

---

# General Principles

- Prioritize readability over cleverness.
- Prefer simple solutions over complex ones.
- Write code for future maintainers.
- Keep functions and components focused on a single responsibility.
- Avoid premature optimization.
- Every change should improve or preserve code quality.

---

# TypeScript

## Strict Mode

TypeScript strict mode is required.

Never disable strict compiler options.

---

## Never use `any`

Do not use:

```ts
const value: any
```

Instead use:

- `unknown`
- Generics
- Discriminated unions
- Proper interfaces
- Zod validation

---

## Prefer Interfaces for Domain Models

```ts
interface Project {
  id: string
  name: string
}
```

Use `type` for:

- unions
- utility types
- mapped types

---

## Explicit Return Types

Public functions should declare return types.

Example:

```ts
function createProject(data: CreateProjectInput): Promise<Project>
```

---

# Project Structure

Business logic must never live inside UI components.

Business logic must never live inside API routes.

Every feature belongs to its own module.

Example:

```text
modules/

projects/

uploads/

nesting/

reports/
```

---

# React

## Prefer Server Components

Default to Server Components.

Only use Client Components when necessary.

Examples:

- forms
- drag-and-drop
- canvas interactions
- browser APIs

---

## Component Size

Components should ideally remain under 200 lines.

Split large components into smaller reusable components.

---

## Single Responsibility

One component should solve one problem.

Avoid components that:

- fetch data
- validate
- transform
- render
- manage complex state

all together.

---

## Props

Prefer explicit props.

Avoid passing entire objects when only a few fields are required.

---

# State Management

Use the simplest solution.

Priority:

1. URL State
2. Server Components
3. React State
4. Context
5. TanStack Query

Avoid global state unless necessary.

---

# Forms

All forms use:

- React Hook Form
- Zod

Validation occurs:

- Client-side
- Server-side

Never trust client validation.

---

# Styling

Use Tailwind CSS only.

Do not use:

- inline styles
- CSS modules
- styled-components

unless explicitly justified.

---

## Design System

Use:

- shadcn/ui

Custom components should follow the same design language.

---

## Responsive Design

Always design mobile-first.

Support:

- Mobile
- Tablet
- Desktop

---

## Dark Mode

Every UI component must support:

- Light
- Dark

Never hardcode colors.

Use design tokens or Tailwind semantic classes.

---

# Internationalization

Never hardcode UI text.

Always use translation keys.

Example:

```ts
t("project.create")
```

Supported languages:

- English
- French

Future:

- Portuguese
- Spanish
- Arabic

---

# API Design

API routes should remain thin.

Routes should:

- authenticate
- validate
- call services
- return responses

No business logic belongs inside routes.

---

# Validation

Every request uses Zod.

Validate:

- body
- query parameters
- route parameters

Never trust external input.

---

# Services

Business logic belongs inside services.

Example:

```text
CreateProjectService

GenerateReportService

GenerateNestingService
```

Services:

- do not know about React
- do not know about HTTP
- do not access browser APIs

---

# Database

Only repositories interact with Prisma.

Components should never import Prisma.

Services should not directly use Prisma.

Use repositories instead.

---

# Error Handling

Never swallow errors.

Never expose internal exceptions.

Return meaningful domain errors.

Log unexpected failures.

---

# Logging

Log:

- uploads
- parsing failures
- payment events
- authentication failures

Do not log:

- passwords
- secrets
- tokens
- personal information

---

# File Upload

Always validate:

- MIME type
- extension
- size

Reject invalid uploads immediately.

Sanitize filenames.

---

# Security

Always:

- use HTTPS
- hash passwords
- verify authorization
- validate inputs
- escape user-generated content

Never trust:

- request bodies
- query parameters
- uploaded files

---

# Performance

Avoid unnecessary:

- renders
- database queries
- network requests

Prefer:

- pagination
- lazy loading
- streaming
- memoization only when needed

---

# Database Queries

Select only required fields.

Avoid N+1 queries.

Prefer transactions when updating related entities.

---

# Naming

Variables:

```ts
project
```

Functions:

```ts
createProject()
```

Booleans:

```ts
isLoading

hasPermission

canDelete
```

Components:

```ts
ProjectCard
```

Hooks:

```ts
useProjects()
```

Services:

```ts
CreateProjectService
```

Repositories:

```ts
ProjectRepository
```

---

# Comments

Code should explain itself.

Comments should explain:

- why

not

- what

Avoid obvious comments.

---

# Testing

Write tests for:

- services
- utilities
- validators

Prefer integration tests over excessive mocking.

Critical workflows require end-to-end tests.

## Test file naming

The filename declares the test layer, so a reader knows the scope without opening it:

| Layer           | Filename                     | Location               | Runner     |
| --------------- | ---------------------------- | ---------------------- | ---------- |
| **Unit**        | `name.test.ts` / `.test.tsx` | co-located with source | Vitest     |
| **Integration** | `name.integration.test.ts`   | co-located with source | Vitest     |
| **E2E**         | `name.spec.ts`               | `tests/e2e/`           | Playwright |

Classification (so the suffix is unambiguous):

- **Unit** — mocks the layer directly below (its collaborator). Fast, no I/O. A route/action
  test that mocks the session + service seam is a **unit** test.
- **Integration** — exercises **two or more real layers, or real infra** together (e.g. a flow
  against an in-memory auth instance, or a repository against a real database).
- **E2E** — a real build driven through the browser.

Both `*.test.ts` and `*.integration.test.ts` are picked up by `pnpm test` (Vitest);
`*.spec.ts` under `tests/e2e/` runs under `pnpm e2e` (Playwright).

---

# Git

Commits should be small.

One feature per commit.

Commit messages:

```text
feat: add project creation

fix: validate uploaded DXF

refactor: simplify nesting service
```

---

# Code Reviews

Before considering work complete, verify:

- TypeScript passes
- ESLint passes
- Tests pass
- No duplicated code
- Error handling exists
- Loading state exists
- Empty state exists
- Responsive layout works
- Dark mode works
- Translation keys added

---

# Definition of Clean Code

Good code should:

- be easy to understand
- minimize duplication
- hide implementation details
- expose clear interfaces
- follow SOLID principles where appropriate
- be testable
- be easy to extend
- avoid unnecessary abstractions

---

# AI Development Rules

When generating code:

1. Follow the project architecture.
2. Reuse existing components before creating new ones.
3. Do not introduce new dependencies without justification.
4. Do not duplicate business logic.
5. Keep API routes thin.
6. Place business logic in services.
7. Use repositories for database access.
8. Prefer composition over inheritance.
9. Explain architectural decisions when they are non-obvious.
10. Generate production-ready code, not prototypes or placeholders.

When requirements are unclear:

- Do not make assumptions.
- Ask for clarification before implementing.

When refactoring:

- Preserve behavior.
- Improve readability.
- Reduce complexity.
- Maintain backward compatibility unless explicitly instructed otherwise.

The objective is to produce code that a senior engineering team would be comfortable maintaining in production.
