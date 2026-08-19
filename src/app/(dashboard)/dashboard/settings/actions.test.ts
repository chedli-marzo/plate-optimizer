import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import type { ServerSession } from "@/server/auth/session"
import { requireUser } from "@/server/auth/session"
import { preferencesService, profileService } from "@/server/di"
import { emailService } from "@/server/email"
import { revalidatePath } from "next/cache"

import {
  changeEmailAction,
  changePasswordAction,
  updateNameAction,
  updatePreferencesAction,
} from "./actions"

/**
 * Action-layer integration tests for the profile Server Actions (FT-010 · R11 · C1).
 *
 * The actions are app glue — authenticate (`requireUser`), validate (shared Zod), delegate to
 * `profileService`, revalidate. These assert that glue end-to-end with the service + framework
 * seams mocked (no DB): unauth redirect propagates, invalid input short-circuits *before* the
 * service is called, service errors map to i18n keys, success revalidates, and the action only
 * ever acts on the **session** user. Validation + error mapping run for real (not mocked) so a
 * drift between the client rules and the action is caught here.
 */

vi.mock("@/server/auth/session", () => ({ requireUser: vi.fn() }))
vi.mock("@/server/di", () => ({
  profileService: { updateName: vi.fn(), changePassword: vi.fn(), changeEmail: vi.fn() },
  preferencesService: { update: vi.fn() },
}))
vi.mock("@/server/email", () => ({
  emailService: { sendEmailChangeNotification: vi.fn() },
}))
vi.mock("next/headers", () => ({ headers: vi.fn(async () => new Headers()) }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

// A minimal authenticated session — only the fields the actions read (`user.id`, `user.email`).
const authedSession = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const requireUserMock = vi.mocked(requireUser)
const updateName = vi.mocked(profileService.updateName)
const changePassword = vi.mocked(profileService.changePassword)
const changeEmail = vi.mocked(profileService.changeEmail)
const updatePreferences = vi.mocked(preferencesService.update)
const sendEmailChangeNotification = vi.mocked(emailService.sendEmailChangeNotification)
const revalidate = vi.mocked(revalidatePath)

beforeEach(() => {
  requireUserMock.mockResolvedValue(authedSession)
})

afterEach(() => {
  vi.clearAllMocks()
})

describe("updateNameAction", () => {
  it("propagates the requireUser redirect when unauthenticated (not swallowed)", async () => {
    // `redirect()` throws a NEXT_REDIRECT control-flow error; the action calls requireUser
    // *outside* its try/catch, so the throw must escape rather than becoming an error result.
    requireUserMock.mockRejectedValueOnce(new Error("NEXT_REDIRECT"))

    await expect(updateNameAction({ name: "Ada Lovelace" })).rejects.toThrow("NEXT_REDIRECT")
    expect(updateName).not.toHaveBeenCalled()
  })

  it("short-circuits on invalid input before calling the service", async () => {
    const result = await updateNameAction({ name: "   " })

    expect(result).toEqual({ ok: false, error: "validation.nameRequired" })
    expect(updateName).not.toHaveBeenCalled()
  })

  it("returns ok and revalidates the dashboard on success", async () => {
    updateName.mockResolvedValue({ ok: true, value: undefined })

    const result = await updateNameAction({ name: "Ada Lovelace" })

    expect(result).toEqual({ ok: true, name: "Ada Lovelace" })
    expect(updateName).toHaveBeenCalledWith({ name: "Ada Lovelace", headers: expect.any(Headers) })
    expect(revalidate).toHaveBeenCalledWith("/dashboard")
  })

  it("maps a service error to an i18n key and does not revalidate", async () => {
    updateName.mockResolvedValue({ ok: false, error: { code: "SOME_CODE" } })

    const result = await updateNameAction({ name: "Ada Lovelace" })

    expect(result).toEqual({ ok: false, error: "errors.generic" })
    expect(revalidate).not.toHaveBeenCalled()
  })

  it("acts only on the session user — a forged id in the payload is ignored", async () => {
    updateName.mockResolvedValue({ ok: true, value: undefined })

    // A tampered client could add an `id`; the action never forwards one — the service is
    // called with the name + session headers only.
    await updateNameAction({ name: "Ada Lovelace", id: "evil" } as { name: string })

    expect(updateName).toHaveBeenCalledWith({ name: "Ada Lovelace", headers: expect.any(Headers) })
    expect(updateName.mock.calls[0]?.[0]).not.toHaveProperty("id")
  })
})

describe("changePasswordAction", () => {
  const valid = {
    currentPassword: "old-password-123",
    newPassword: "new-password-456",
    confirmPassword: "new-password-456",
  }

  it("short-circuits when confirmation does not match, before the service", async () => {
    const result = await changePasswordAction({ ...valid, confirmPassword: "different-789012" })

    expect(result).toEqual({ ok: false, error: "validation.passwordMismatch" })
    expect(changePassword).not.toHaveBeenCalled()
  })

  it("forwards only current + new password (never confirmPassword) on success", async () => {
    changePassword.mockResolvedValue({ ok: true, value: undefined })

    const result = await changePasswordAction(valid)

    expect(result).toEqual({ ok: true })
    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: "old-password-123",
      newPassword: "new-password-456",
      headers: expect.any(Headers),
    })
    expect(changePassword.mock.calls[0]?.[0]).not.toHaveProperty("confirmPassword")
  })

  it("maps a wrong-current-password error to its specific key", async () => {
    changePassword.mockResolvedValue({ ok: false, error: { code: "INVALID_PASSWORD" } })

    const result = await changePasswordAction(valid)

    expect(result).toEqual({ ok: false, error: "errors.invalidCurrentPassword" })
  })
})

describe("changeEmailAction", () => {
  it("rejects an unchanged address (session-bound rule) before the service", async () => {
    const result = await changeEmailAction({ newEmail: "ada@example.com" })

    expect(result).toEqual({ ok: false, error: "validation.emailUnchanged" })
    expect(changeEmail).not.toHaveBeenCalled()
  })

  it("succeeds and notifies the current address on a valid change", async () => {
    changeEmail.mockResolvedValue({ ok: true, value: undefined })
    sendEmailChangeNotification.mockResolvedValue({ ok: true, value: undefined })

    const result = await changeEmailAction({ newEmail: "ada.new@example.com" })

    expect(result).toEqual({ ok: true })
    expect(changeEmail).toHaveBeenCalledWith({
      newEmail: "ada.new@example.com",
      headers: expect.any(Headers),
    })
    // Security heads-up goes to the *current* (session) address, not the new one.
    expect(sendEmailChangeNotification).toHaveBeenCalledWith({
      to: "ada@example.com",
      url: "http://localhost:3000/login",
    })
  })

  it("still succeeds when the best-effort notification reports failure", async () => {
    changeEmail.mockResolvedValue({ ok: true, value: undefined })
    // The notification is best-effort — a failed heads-up must not fail the email change.
    sendEmailChangeNotification.mockResolvedValue({
      ok: false,
      error: { type: "SEND_FAILED", message: "The email could not be sent." },
    })

    const result = await changeEmailAction({ newEmail: "ada.new@example.com" })

    expect(result).toEqual({ ok: true })
  })
})

describe("updatePreferencesAction", () => {
  const valid = {
    defaultKerf: 0.2,
    defaultMinSpacing: 5,
    defaultEdgeMargin: 10,
    units: "MM",
  } as const

  it("propagates the requireUser redirect when unauthenticated (not swallowed)", async () => {
    requireUserMock.mockRejectedValueOnce(new Error("NEXT_REDIRECT"))

    await expect(updatePreferencesAction(valid)).rejects.toThrow("NEXT_REDIRECT")
    expect(updatePreferences).not.toHaveBeenCalled()
  })

  it("delegates to the service on the session user and revalidates settings on success", async () => {
    updatePreferences.mockResolvedValue({ ok: true, value: valid })

    const result = await updatePreferencesAction(valid)

    expect(result).toEqual({ ok: true, preferences: valid })
    expect(updatePreferences).toHaveBeenCalledWith("user_1", valid)
    expect(revalidate).toHaveBeenCalledWith("/dashboard/settings")
  })

  it("maps INVALID_FIELDS to its i18n key and does not revalidate", async () => {
    updatePreferences.mockResolvedValue({ ok: false, error: { code: "INVALID_FIELDS" } })

    const result = await updatePreferencesAction(valid)

    expect(result).toEqual({ ok: false, error: "preferences.errors.invalidFields" })
    expect(revalidate).not.toHaveBeenCalled()
  })

  it("maps INTERNAL to its i18n key", async () => {
    updatePreferences.mockResolvedValue({ ok: false, error: { code: "INTERNAL" } })

    const result = await updatePreferencesAction(valid)

    expect(result).toEqual({ ok: false, error: "preferences.errors.generic" })
  })
})
