"use server"

import { headers } from "next/headers"
import { revalidatePath } from "next/cache"

import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { mapAuthErrorCode } from "@/modules/auth/map-auth-error"
import { authValidators } from "@/modules/auth/validators"
import { requireUser } from "@/server/auth/session"
import { profileService } from "@/server/di"
import { logger } from "@/server/observability/logger"

/**
 * Profile Server Actions (FT-010 · R9). App-glue only: authenticate (`requireUser`), validate
 * (shared Zod), delegate to the service, revalidate. Business logic lives in `profileService`.
 *
 * The target user is always the **session** user — no user id is accepted from the client, so a
 * forged/extra id in the payload is ignored (Security Model → Authorization). `error` values are
 * i18n keys relative to the `auth` namespace; the form resolves them via `useTranslations`.
 */

export type ActionResult = { readonly ok: true } | { readonly ok: false; readonly error: string }

export type UpdateNameResult =
  { readonly ok: true; readonly name: string } | { readonly ok: false; readonly error: string }

export async function updateNameAction(input: { name: string }): Promise<UpdateNameResult> {
  // May redirect to /login when unauthenticated — intentionally outside the try/catch below.
  const session = await requireUser()

  const parsed = authValidators.profileName.safeParse(input)
  if (!parsed.success) {
    // Client validates first; a failure here is a tampered/bypassed request. Surface the shared
    // field key without echoing the rejected value.
    return { ok: false, error: parsed.error.issues[0]?.message ?? "errors.generic" }
  }

  try {
    const result = await profileService.updateName({
      name: parsed.data.name,
      headers: await headers(),
    })

    if (!result.ok) {
      logger.warn("profile name update rejected", {
        event: "profile_name_update_rejected",
        userId: session.user.id,
      })
      return { ok: false, error: mapAuthErrorCode(result.error.code) }
    }

    revalidatePath(AUTH_ROUTES.dashboard)
    logger.info("profile name updated", {
      event: "profile_name_updated",
      userId: session.user.id,
    })
    return { ok: true, name: parsed.data.name }
  } catch (error) {
    logger.error(
      "profile name update failed",
      { event: "profile_name_update_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown profile update error"),
    )
    return { ok: false, error: "errors.generic" }
  }
}

export async function changePasswordAction(input: {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}): Promise<ActionResult> {
  const session = await requireUser()

  const parsed = authValidators.changePassword.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "errors.generic" }
  }

  try {
    // `confirmPassword` is a UI-only guard — it never leaves the action.
    const result = await profileService.changePassword({
      currentPassword: parsed.data.currentPassword,
      newPassword: parsed.data.newPassword,
      headers: await headers(),
    })

    if (!result.ok) {
      logger.warn("password change rejected", {
        event: "password_change_rejected",
        userId: session.user.id,
      })
      return { ok: false, error: mapAuthErrorCode(result.error.code) }
    }

    logger.info("password changed", { event: "password_changed", userId: session.user.id })
    return { ok: true }
  } catch (error) {
    logger.error(
      "password change failed",
      { event: "password_change_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown password change error"),
    )
    return { ok: false, error: "errors.generic" }
  }
}
