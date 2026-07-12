import { z } from "zod"

import { err, ok, type Result } from "@/server/result"

/**
 * Confirm/edit field validation (FT-040 · R4) — the single source of truth for _are these
 * manufacturing fields well-formed?_. Consumed by the **service** (`ParseService`, → `INVALID_FIELDS`)
 * and reused at the transport edge + review forms (R5/R6). Payload validation only — no authorization,
 * no ownership, no geometry (the client never supplies geometry on confirm; it's copied server-side).
 *
 * Messages are i18n **keys** relative to the `parts` namespace (`validation.*`), resolved by the form.
 * `material` is length-bounded, **not** an allowlist — there is no material catalog until FT-080, so an
 * allowlist would invent a business rule; this becomes an FK/enum check then.
 */
export const MAX_MATERIAL_LENGTH = 64

export const confirmPartFieldsSchema = z
  .object({
    quantity: z.coerce
      .number()
      .int({ message: "validation.quantityInvalid" })
      .min(1, { message: "validation.quantityMin" }),
    // > 0 and finite: `.gt(0)` alone would admit Infinity, so guard finiteness explicitly.
    thickness: z.coerce
      .number()
      .gt(0, { message: "validation.thicknessPositive" })
      .refine(Number.isFinite, { message: "validation.thicknessPositive" }),
    material: z
      .string()
      .trim()
      .min(1, { message: "validation.materialRequired" })
      .max(MAX_MATERIAL_LENGTH, { message: "validation.materialMax" }),
    // Clockwise degrees, [0, 360). `.lt(360)` also rejects Infinity.
    rotation: z.coerce
      .number()
      .min(0, { message: "validation.rotationRange" })
      .lt(360, { message: "validation.rotationRange" }),
  })
  .strip()

export type ConfirmPartFields = z.infer<typeof confirmPartFieldsSchema>

/**
 * Service-facing guard: parse arbitrary input into the validated fields, collapsing any Zod failure to
 * the single `"INVALID_FIELDS"` token the service maps to `PartError`. (The transport keeps the schema
 * for field-level form messages; the service only needs pass/fail.)
 */
export const validateConfirmPartFields = (
  input: unknown,
): Result<ConfirmPartFields, "INVALID_FIELDS"> => {
  const parsed = confirmPartFieldsSchema.safeParse(input)
  return parsed.success ? ok(parsed.data) : err("INVALID_FIELDS")
}

/**
 * Transport request validation (FT-040 · R5) — well-formedness of the ids/scope the route + actions
 * receive, before any service/DB round-trip. Messages are `parts`-namespace i18n keys
 * (`validation.*`); `.strip()` drops any extra client field (a `userId`, a `polygon`, a `status`) so
 * it is never forwarded. Field values reuse `confirmPartFieldsSchema` above.
 *
 * **Ids are cuids, but not one flavour:** Prisma `@default(cuid())` emits **cuid v1** (`c…`, 25 chars)
 * for `Project`/`DetectedPart`/`ConfirmedPart`, while the uploads service mints **file ids with
 * `@paralleldrive/cuid2`** (v2 — 24 chars, any leading letter) so the storage key can embed the id
 * before insert (FT-030 · R4). A plain `z.cuid()` (v1 only) rejects a real `fileId`. So validate
 * either flavour by shape — 24–25 lowercase-alphanumeric chars, leading letter — purely to reject
 * garbage cheaply; the service still owner-checks and resolves the actual row (ids are opaque here,
 * not a security boundary). Kept generator-agnostic on purpose: a table switching cuid strategy later
 * must not silently start 400-ing.
 */
const cuid = z.string().regex(/^[a-z][a-z0-9]{23,24}$/i, { message: "validation.idInvalid" })

/** Readability helper for the list scope: true iff exactly one of the two is present. */
const exactlyOne = (a: unknown, b: unknown): boolean => (a === undefined) !== (b === undefined)

/** POST /api/parts/parse body — the route needs only the fileId (it returns JSON, no revalidation). */
export const parseRequestSchema = z.object({ fileId: cuid }).strip()

/**
 * `parseAction` input — adds `projectId` for `revalidatePath` only. The service still derives the
 * file's real project from `fileId` and owner-checks it independently, so `projectId` here is a cache
 * hint, never an authorization input.
 */
export const parseActionSchema = z.object({ projectId: cuid, fileId: cuid }).strip()

/**
 * GET /api/parts — EXACTLY ONE of `fileId` (→ detected parts) / `projectId` (→ confirmed parts).
 * Both or neither is a `400` (well-formedness) before the service is called.
 */
export const partsListQuerySchema = z
  .object({ fileId: cuid.optional(), projectId: cuid.optional() })
  .strip()
  .refine((q) => exactlyOne(q.fileId, q.projectId), { message: "validation.listScope" })

/** `confirmPartAction` id params (fields are validated separately with `confirmPartFieldsSchema`). */
export const confirmPartParamsSchema = z.object({ projectId: cuid, detectedPartId: cuid }).strip()

/** `updateConfirmedPartAction` / `deleteConfirmedPartAction` id params. */
export const confirmedPartRefSchema = z.object({ projectId: cuid, id: cuid }).strip()

export type ParseRequest = z.infer<typeof parseRequestSchema>
export type PartsListQuery = z.infer<typeof partsListQuerySchema>
