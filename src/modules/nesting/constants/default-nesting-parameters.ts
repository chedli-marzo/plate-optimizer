import type { PricingMode, RotationMode } from "@/server/db"

/**
 * The editable nesting-parameter field values (FT-050 · R2) — the form's shape and the
 * {@link NestingParametersService} public contract. **Not** the DB row: no `id`/`projectId`/
 * timestamps (those stay in the repository's `NestingParametersView`). `material`/`pricePerSheet`
 * are nullable (unspecified). See docs/features/05-sheet-constraints/05-sheet-constraints.md § Domain
 * Model.
 */
export interface NestingParametersValues {
  readonly sheetWidth: number // mm, > 0
  readonly sheetHeight: number // mm, > 0
  readonly sheetThickness: number // mm, > 0
  readonly material: string | null // null = unspecified
  readonly pricingMode: PricingMode // cost basis: PER_SHEET (default) or PER_KG
  readonly pricePerSheet: number | null // null = cost not computed when PER_SHEET (FT-070)
  readonly pricePerKg: number | null // null = cost not computed when PER_KG
  readonly materialDensity: number // kg/m³, > 0
  readonly kerf: number // mm, >= 0
  readonly minSpacing: number // mm, >= 0
  readonly edgeMargin: number // mm, >= 0
  readonly rotationMode: RotationMode
}

/**
 * The single source of truth for empty-form defaults (FT-050 · R2). R1 deliberately put **no** DB
 * `@default` on the config columns, so this constant is the ONLY place defaults live — an upsert
 * always writes a full validated set, so a second (DB) default source would only risk drift. Sensible
 * fabrication defaults; density is steel (kg/m³ — FT-070 converts mm³→m³ before weight).
 */
export const DEFAULT_NESTING_PARAMETERS: NestingParametersValues = {
  sheetWidth: 3000,
  sheetHeight: 1500,
  sheetThickness: 3,
  material: null,
  pricingMode: "PER_SHEET",
  pricePerSheet: null,
  pricePerKg: null,
  materialDensity: 7850,
  kerf: 0.2,
  minSpacing: 5,
  edgeMargin: 10,
  rotationMode: "STEP_90",
}
