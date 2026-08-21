import type { SheetStockErrorCode } from "./services/sheet-stock.service"

/**
 * Presentation for each {@link SheetStockErrorCode} (FT-160) — the single source the stock-library Server
 * Actions read: `.key` is an i18n key under the `stock` namespace. Mirrors `preferencesErrorPresentation`.
 * `satisfies Record<…>` makes a new code fail to compile until it has a presentation. `NOT_FOUND` stays
 * non-enumerating (a foreign row is indistinguishable from a missing one).
 */
export const sheetStockErrorPresentation = {
  INVALID_FIELDS: { status: 400, key: "stock.errors.invalidFields" },
  NOT_FOUND: { status: 404, key: "stock.errors.notFound" },
  INTERNAL: { status: 500, key: "stock.errors.generic" },
} satisfies Record<SheetStockErrorCode, { status: number; key: string }>
