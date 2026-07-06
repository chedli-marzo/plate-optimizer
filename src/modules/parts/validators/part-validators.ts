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
