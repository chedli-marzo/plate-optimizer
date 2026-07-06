import { z } from "zod"

import type { ListQuery } from "../domain/project.types"

/**
 * Project input validation (FT-020 · R3) — the single source of truth for _is this input
 * well-formed?_. Consumed by both the client forms (via `@hookform/resolvers/zod`) and the
 * server (R4 routes / Server Actions), so the two can never diverge. Grouped under
 * `projectValidators` (mirrors `authValidators`) with `z.infer` types for consumers.
 *
 * **Payload validation only** — no authorization, no domain rules, no status machine
 * (those live in `ProjectService`, R2). Nothing here imports Prisma, `next/headers`, or the
 * session. Error `message`s are i18n **keys** relative to the `projects` namespace
 * (`validation.*`), resolved by the form through `useTranslations("projects")`.
 */

/** Page size bounds — shared by the schema, the repository, tests, and the R5 pagination UI. */
export const DEFAULT_LIST_LIMIT = 20
export const MAX_LIST_LIMIT = 100

// Name: required, trimmed, 1–120 chars after trim (parent doc; wider than auth's 100).
const name = z
  .string()
  .trim()
  .min(1, { message: "validation.nameRequired" })
  .max(120, { message: "validation.nameMax" })

// `.strip()` is Zod's default, stated explicitly so the policy is visible: any extra field
// (a client-supplied userId/status/id) is dropped, never forwarded to the service.
const createSchema = z.object({ name }).strip()
const renameSchema = z.object({ name }).strip()

// Route param for `/projects/[id]`. Every id is a cuid (`@default(cuid())`, R1) — so the
// param is validated before any DB round-trip, keeping *every* external input Zod-checked.
const idParamSchema = z.object({ id: z.cuid({ message: "validation.idInvalid" }) }).strip()

/**
 * List query — the **single parse boundary for URL search params** (R4 `GET /api/projects`
 * receives every value as a string). `limit` is coerced from a string and bounded (never
 * clamped — an out-of-range value rejects); `filter`/`limit` default. `cursor` stays
 * **opaque** (its keyset encoding is internal to the repository); a malformed cursor is
 * caught downstream and mapped to `INVALID_CURSOR` (R2 · C1), not here.
 */
const listQuerySchema = z
  .object({
    filter: z.enum(["active", "archived", "all"]).default("active"),
    cursor: z.string().min(1).optional(),
    limit: z.coerce
      .number()
      .int({ message: "validation.limitInvalid" })
      .min(1, { message: "validation.limitInvalid" })
      .max(MAX_LIST_LIMIT, { message: "validation.limitMax" })
      .default(DEFAULT_LIST_LIMIT),
  })
  .strip()

export const projectValidators = {
  create: createSchema,
  rename: renameSchema,
  idParam: idParamSchema,
  listQuery: listQuerySchema,
} as const

export type CreateProjectInput = z.infer<typeof createSchema>
export type RenameProjectInput = z.infer<typeof renameSchema>
export type ProjectIdParam = z.infer<typeof idParamSchema>
export type ProjectListQueryInput = z.infer<typeof listQuerySchema>

// Compile-time guard: the parsed list query IS the domain contract the service consumes, so
// R4 forwards it with no adapter. Fails to typecheck if the schema and `ListQuery` drift.
type Assignable<A extends B, B> = A
export type _ListQueryMatchesDomain = Assignable<ProjectListQueryInput, ListQuery>
