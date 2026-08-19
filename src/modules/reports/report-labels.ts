/**
 * The localized strings the PDF document needs (FT-080 · R1). The document is **translation-free** — the
 * route builds this bundle from `getTranslations("reports")` (server-side, request locale) and passes it
 * in, mirroring the `EmailService` labels precedent. Units (`mm`, `kg`, `%`) are universal and formatted
 * inline, not translated.
 */
export interface ReportLabels {
  readonly title: string
  readonly projectHeading: string
  readonly status: string
  readonly runAt: string
  readonly mode: string
  readonly metricsHeading: string
  readonly utilization: string
  readonly waste: string
  readonly sheetsRequired: string
  readonly materialHeading: string
  readonly materialName: string
  readonly sheetSize: string
  readonly thickness: string
  readonly density: string
  readonly weight: string
  readonly costHeading: string
  readonly pricePerSheet: string
  readonly pricePerKg: string
  readonly totalCost: string
  readonly notComputed: string
  readonly notSpecified: string
  readonly sheetsHeading: string
  /** e.g. `(n) => "Sheet 1"` — the route interpolates via next-intl. */
  readonly sheet: (n: number) => string
  readonly sheetUtilization: string
}
