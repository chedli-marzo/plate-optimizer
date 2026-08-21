import { z } from "zod"

import { err, ok, type Result } from "@/server/result"

/**
 * Stock-format field validation (FT-160) — the single source of truth for _is this stock row
 * well-formed?_. Consumed by {@link SheetStockService} (→ `INVALID_FIELDS`) and the library form
 * (field-level messages, i18n keys under the `stock` namespace). Payload validation only — no
 * authorization (the action binds the owner to the session user). `z.coerce` so the form's string
 * number inputs parse; `.strip()` drops any extra client field (an `id`/`userId`) so it is never
 * forwarded from the write.
 */

// `> 0` with an explicit finiteness guard: `.positive()` alone admits `Infinity`.
const positive = (message: string) =>
  z.coerce.number().positive({ message }).refine(Number.isFinite, { message })

export const sheetStockSchema = z
  .object({
    label: z
      .string()
      .trim()
      .min(1, "stock.validation.labelRequired")
      .max(64, "stock.validation.labelMax"),
    width: positive("stock.validation.widthPositive"),
    height: positive("stock.validation.heightPositive"),
    thickness: positive("stock.validation.thicknessPositive"),
    material: z
      .string()
      .trim()
      .min(1, "stock.validation.materialRequired")
      .max(64, "stock.validation.materialMax"),
    // Optional price: an empty string coerces to null (not priced), a value must be >= 0 and finite.
    pricePerSheet: z
      .union([z.literal(""), z.coerce.number().min(0).refine(Number.isFinite)])
      .transform((v) => (v === "" ? null : v))
      .nullable()
      .catch(null),
    isActive: z.coerce.boolean().default(true),
  })
  .strip()

export type SheetStockFields = z.infer<typeof sheetStockSchema>

/**
 * Service-facing guard: parse arbitrary input into validated stock values, collapsing any Zod failure
 * to the single `"INVALID_FIELDS"` token the service maps to `SheetStockError`. (The action keeps the
 * schema for field-level form messages; the service only needs pass/fail.)
 */
export const validateSheetStock = (input: unknown): Result<SheetStockFields, "INVALID_FIELDS"> => {
  const parsed = sheetStockSchema.safeParse(input)
  return parsed.success ? ok(parsed.data) : err("INVALID_FIELDS")
}
