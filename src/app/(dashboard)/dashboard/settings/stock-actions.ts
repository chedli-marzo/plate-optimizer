"use server"

import { revalidatePath } from "next/cache"

import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { sheetStockErrorPresentation, type SheetStockFields } from "@/modules/nesting"
import { requireUser } from "@/server/auth/session"
import { sheetStockService } from "@/server/di"
import { logger } from "@/server/observability/logger"

/**
 * Stock-library Server Actions (FT-160 · R2). App-glue only: authenticate (`requireUser`), delegate to
 * `sheetStockService`, revalidate the settings route. The owner is always the **session** user — no user
 * id is accepted from the client (a forged one is ignored). `error` values are i18n keys under the
 * `stock` namespace, resolved by the client dialogs. Business logic (validation, ownership, `NOT_FOUND`)
 * lives in the service; the service validates the fields, so the actions forward the payload verbatim.
 */

const GENERIC = "errors.generic"

export type StockActionResult =
  { readonly ok: true } | { readonly ok: false; readonly error: string }

export async function createStockAction(input: SheetStockFields): Promise<StockActionResult> {
  const session = await requireUser()
  try {
    const result = await sheetStockService.create(session.user.id, input)
    if (!result.ok) return { ok: false, error: sheetStockErrorPresentation[result.error.code].key }
    revalidatePath(AUTH_ROUTES.settings)
    logger.info("stock format created", { event: "stock_created", userId: session.user.id })
    return { ok: true }
  } catch (error) {
    logger.error(
      "stock create failed",
      { event: "stock_create_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown stock create error"),
    )
    return { ok: false, error: GENERIC }
  }
}

export async function updateStockAction(
  input: { id: string } & SheetStockFields,
): Promise<StockActionResult> {
  const session = await requireUser()
  const { id, ...fields } = input
  try {
    const result = await sheetStockService.update(session.user.id, id, fields)
    if (!result.ok) return { ok: false, error: sheetStockErrorPresentation[result.error.code].key }
    revalidatePath(AUTH_ROUTES.settings)
    logger.info("stock format updated", { event: "stock_updated", userId: session.user.id })
    return { ok: true }
  } catch (error) {
    logger.error(
      "stock update failed",
      { event: "stock_update_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown stock update error"),
    )
    return { ok: false, error: GENERIC }
  }
}

export async function removeStockAction(input: { id: string }): Promise<StockActionResult> {
  const session = await requireUser()
  try {
    const result = await sheetStockService.remove(session.user.id, input.id)
    if (!result.ok) return { ok: false, error: sheetStockErrorPresentation[result.error.code].key }
    revalidatePath(AUTH_ROUTES.settings)
    logger.info("stock format removed", { event: "stock_removed", userId: session.user.id })
    return { ok: true }
  } catch (error) {
    logger.error(
      "stock remove failed",
      { event: "stock_remove_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown stock remove error"),
    )
    return { ok: false, error: GENERIC }
  }
}
