import { z } from "zod"

import { err, ok, type Result } from "@/server/result"

import type { NestingParametersValues } from "../constants/default-nesting-parameters"

/**
 * Nesting-parameter field validation (FT-050 · R2) — the single source of truth for _are these sheet
 * + cutting-constraint fields well-formed?_. Consumed by {@link NestingParametersService}
 * (→ `INVALID_FIELDS`), the transport (R3), and the review form (R4). Payload validation only — no
 * ownership, no authorization (the service owner-checks the project separately).
 *
 * Messages are i18n **keys** under the `nesting` namespace (`validation.*`), resolved by the form.
 * `z.coerce` so the R4 form's string inputs parse to numbers (FT-040 R6 precedent). `.strip()` drops
 * any extra client field (a `userId`/`projectId`/`id`) so it is never forwarded. `material` is
 * length-bounded, **not** an allowlist — there is no material catalog until FT-080.
 */
export const MAX_MATERIAL_LENGTH = 64

// `> 0` / `>= 0` with an explicit finiteness guard: `.gt(0)`/`.min(0)` alone admit `Infinity`.
const positive = (message: string) =>
  z.coerce.number().gt(0, { message }).refine(Number.isFinite, { message })
const nonNegative = (message: string) =>
  z.coerce.number().min(0, { message }).refine(Number.isFinite, { message })

// Empty string / whitespace / null / undefined → null; otherwise pass the value through untouched.
const emptyToNull = (v: unknown): unknown => {
  if (v == null) return null
  if (typeof v === "string" && v.trim() === "") return null
  return v
}

export const nestingParametersSchema = z
  .object({
    sheetWidth: positive("validation.sheetWidthPositive"),
    sheetHeight: positive("validation.sheetHeightPositive"),
    sheetThickness: positive("validation.sheetThicknessPositive"),
    material: z.preprocess(
      emptyToNull,
      z
        .string()
        .trim()
        .min(1, { message: "validation.materialRequired" })
        .max(MAX_MATERIAL_LENGTH, { message: "validation.materialMax" })
        .nullable(),
    ),
    pricingMode: z.enum(["PER_SHEET", "PER_KG"], {
      message: "validation.pricingModeInvalid",
    }),
    pricePerSheet: z.preprocess(emptyToNull, nonNegative("validation.pricePositive").nullable()),
    pricePerKg: z.preprocess(emptyToNull, nonNegative("validation.pricePositive").nullable()),
    materialDensity: positive("validation.densityPositive"),
    kerf: nonNegative("validation.kerfNonNegative"),
    minSpacing: nonNegative("validation.minSpacingNonNegative"),
    edgeMargin: nonNegative("validation.edgeMarginNonNegative"),
    rotationMode: z.enum(["NONE", "STEP_90", "FREE"], {
      message: "validation.rotationModeInvalid",
    }),
  })
  .strip()

export type NestingParametersFields = z.infer<typeof nestingParametersSchema>

/**
 * Service-facing guard: parse arbitrary input into validated values, collapsing any Zod failure to
 * the single `"INVALID_FIELDS"` token the service maps to `NestingParamsError`. (The transport keeps
 * the schema for field-level form messages; the service only needs pass/fail.)
 */
export const validateNestingParameters = (
  input: unknown,
): Result<NestingParametersValues, "INVALID_FIELDS"> => {
  const parsed = nestingParametersSchema.safeParse(input)
  return parsed.success ? ok(parsed.data) : err("INVALID_FIELDS")
}

/**
 * Transport request scope (FT-050 · R3) — the id the GET query / PUT body / Server Action carry,
 * validated before any service/DB round-trip. Every FT-050 id is a `projectId` (Prisma
 * `@default(cuid())` = cuid v1), so `z.cuid()` is correct — there is no cuid2 file-id in this feature.
 * `.strip()` drops any extra client field. Field values are validated separately by
 * `nestingParametersSchema` (which strips this `projectId`), so the two parses never interfere.
 */
const cuid = z.cuid({ message: "validation.idInvalid" })

export const nestingParametersScopeSchema = z.object({ projectId: cuid }).strip()

export type NestingParametersScope = z.infer<typeof nestingParametersScopeSchema>
