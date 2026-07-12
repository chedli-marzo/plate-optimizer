import { z } from "zod"

import { err, ok, type Result } from "@/server/result"

import type { UserPreferencesValues } from "../constants/default-preferences"

/**
 * User-preference field validation (FT-090) — the single source of truth for _are these preference
 * fields well-formed?_. Consumed by {@link PreferencesService} (→ `INVALID_FIELDS`) and the settings
 * form (field-level messages). Payload validation only — no authorization (the action binds the target
 * to the session user).
 *
 * Messages are i18n **keys** under the `settings` namespace (`preferences.validation.*`), resolved by
 * the form. `z.coerce` so the form's string inputs parse to numbers (FT-050 precedent). `.strip()`
 * drops any extra client field (a `userId`/`id`) so it is never forwarded.
 */

// `>= 0` with an explicit finiteness guard: `.min(0)` alone admits `Infinity`.
const nonNegative = (message: string) =>
  z.coerce.number().min(0, { message }).refine(Number.isFinite, { message })

export const userPreferencesSchema = z
  .object({
    defaultKerf: nonNegative("preferences.validation.kerfNonNegative"),
    defaultMinSpacing: nonNegative("preferences.validation.minSpacingNonNegative"),
    defaultEdgeMargin: nonNegative("preferences.validation.edgeMarginNonNegative"),
    units: z.enum(["MM", "IN"], { message: "preferences.validation.unitsInvalid" }),
  })
  .strip()

export type UserPreferencesFields = z.infer<typeof userPreferencesSchema>

/**
 * Service-facing guard: parse arbitrary input into validated values, collapsing any Zod failure to the
 * single `"INVALID_FIELDS"` token the service maps to `PreferencesError`. (The action keeps the schema
 * for field-level form messages; the service only needs pass/fail.)
 */
export const validateUserPreferences = (
  input: unknown,
): Result<UserPreferencesValues, "INVALID_FIELDS"> => {
  const parsed = userPreferencesSchema.safeParse(input)
  return parsed.success ? ok(parsed.data) : err("INVALID_FIELDS")
}
