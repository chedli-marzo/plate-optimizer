"use server"

import { headers } from "next/headers"
import { revalidatePath } from "next/cache"

import { env } from "@/config/env"
import { AUTH_ROUTES } from "@/modules/auth/constants/auth-routes"
import { mapAuthError } from "@/modules/auth/map-auth-error"
import { authValidators } from "@/modules/auth/validators"
import {
  preferencesErrorPresentation,
  type UserPreferencesFields,
  type UserPreferencesValues,
} from "@/modules/preferences"
import { requireUser } from "@/server/auth/session"
import { preferencesService, profileService } from "@/server/di"
import { emailService } from "@/server/email"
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

export type UpdatePreferencesResult =
  | { readonly ok: true; readonly preferences: UserPreferencesValues }
  | { readonly ok: false; readonly error: string }

/**
 * Preferences Server Action (FT-090). The target is always the **session** user — no id is accepted
 * from the client. The service validates the fields (client validates first via the shared schema; a
 * failure here is a tampered request) and upserts the single `UserPreferences` row. `error` is an i18n
 * key relative to the `settings` namespace, resolved by the form. Revalidates the settings route so a
 * re-render reflects the saved values; project pages pick up the new default seed on next navigation.
 */
export async function updatePreferencesAction(
  input: UserPreferencesFields,
): Promise<UpdatePreferencesResult> {
  const session = await requireUser()

  try {
    const result = await preferencesService.update(session.user.id, input)

    if (!result.ok) {
      logger.warn("preferences update rejected", {
        event: "preferences_update_rejected",
        userId: session.user.id,
      })
      return { ok: false, error: preferencesErrorPresentation[result.error.code].key }
    }

    revalidatePath(AUTH_ROUTES.settings)
    logger.info("preferences updated", {
      event: "preferences_updated",
      userId: session.user.id,
    })
    return { ok: true, preferences: result.value }
  } catch (error) {
    logger.error(
      "preferences update failed",
      { event: "preferences_update_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown preferences update error"),
    )
    return { ok: false, error: "preferences.errors.generic" }
  }
}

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
      return { ok: false, error: mapAuthError({ code: result.error.code }) }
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
      return { ok: false, error: mapAuthError({ code: result.error.code }) }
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

export async function changeEmailAction(input: { newEmail: string }): Promise<ActionResult> {
  const session = await requireUser()

  // The current email (from the session) binds the "must differ" rule — the client can't supply it.
  const parsed = authValidators.changeEmail(session.user.email).safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "errors.generic" }
  }

  try {
    // Better Auth emails the verification link to the new address; the stored email is unchanged
    // until it's confirmed.
    const result = await profileService.changeEmail({
      newEmail: parsed.data.newEmail,
      headers: await headers(),
    })

    if (!result.ok) {
      logger.warn("email change rejected", {
        event: "email_change_rejected",
        userId: session.user.id,
      })
      return { ok: false, error: mapAuthError({ code: result.error.code }) }
    }

    // Security heads-up to the current (old) address. Best-effort: `emailService` logs its own
    // failures and never throws, and a failed notice must not fail the change itself.
    const reviewUrl = new URL(AUTH_ROUTES.login, env.BETTER_AUTH_URL).toString()
    await emailService.sendEmailChangeNotification({ to: session.user.email, url: reviewUrl })

    logger.info("email change requested", {
      event: "email_change_requested",
      userId: session.user.id,
    })
    return { ok: true }
  } catch (error) {
    logger.error(
      "email change failed",
      { event: "email_change_failed", userId: session.user.id },
      error instanceof Error ? error : new Error("unknown email change error"),
    )
    return { ok: false, error: "errors.generic" }
  }
}
