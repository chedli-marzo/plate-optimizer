import { describe, expect, it, vi } from "vitest"
import { APIError } from "better-auth"

import { createProfileService } from "./profile.service"

/**
 * Unit tests for the profile service (FT-010 · R9). The Better Auth gateway is mocked, so these
 * assert the service's contract only: delegation, `APIError` → `Result` normalization, and that
 * truly unexpected throws propagate (the Server Action logs those).
 */
describe("profileService.updateName", () => {
  const headers = new Headers()

  it("returns ok and forwards the name + headers when the gateway succeeds", async () => {
    const updateUser = vi.fn().mockResolvedValue(undefined)
    const service = createProfileService({
      auth: { updateUser, changePassword: vi.fn(), changeEmail: vi.fn() },
    })

    const result = await service.updateName({ name: "Ada Lovelace", headers })

    expect(result).toEqual({ ok: true, value: undefined })
    expect(updateUser).toHaveBeenCalledWith({ name: "Ada Lovelace", headers })
  })

  it("normalizes a Better Auth APIError to a Result error carrying its code", async () => {
    const updateUser = vi
      .fn()
      .mockRejectedValue(new APIError("BAD_REQUEST", { code: "SOME_CODE", message: "nope" }))
    const service = createProfileService({
      auth: { updateUser, changePassword: vi.fn(), changeEmail: vi.fn() },
    })

    const result = await service.updateName({ name: "x", headers })

    expect(result).toEqual({ ok: false, error: { code: "SOME_CODE" } })
  })

  it("rethrows unexpected (non-APIError) failures for the caller to handle", async () => {
    const updateUser = vi.fn().mockRejectedValue(new Error("network down"))
    const service = createProfileService({
      auth: { updateUser, changePassword: vi.fn(), changeEmail: vi.fn() },
    })

    await expect(service.updateName({ name: "Ada", headers })).rejects.toThrow("network down")
  })
})

describe("profileService.changePassword", () => {
  const headers = new Headers()

  it("forwards revokeOtherSessions: true and only the two passwords (never confirmPassword)", async () => {
    const changePassword = vi.fn().mockResolvedValue(undefined)
    const service = createProfileService({
      auth: { updateUser: vi.fn(), changePassword, changeEmail: vi.fn() },
    })

    const result = await service.changePassword({
      currentPassword: "old-password-123",
      newPassword: "new-password-456",
      headers,
    })

    expect(result).toEqual({ ok: true, value: undefined })
    expect(changePassword).toHaveBeenCalledWith({
      currentPassword: "old-password-123",
      newPassword: "new-password-456",
      revokeOtherSessions: true,
      headers,
    })
    // The service signature has no `confirmPassword`, so it can never reach the gateway.
    expect(changePassword.mock.calls[0]?.[0]).not.toHaveProperty("confirmPassword")
  })

  it("normalizes a wrong-current-password APIError to a Result error carrying its code", async () => {
    const changePassword = vi
      .fn()
      .mockRejectedValue(new APIError("BAD_REQUEST", { code: "INVALID_PASSWORD", message: "no" }))
    const service = createProfileService({
      auth: { updateUser: vi.fn(), changePassword, changeEmail: vi.fn() },
    })

    const result = await service.changePassword({
      currentPassword: "wrong",
      newPassword: "new-password-456",
      headers,
    })

    expect(result).toEqual({ ok: false, error: { code: "INVALID_PASSWORD" } })
  })

  it("rethrows unexpected (non-APIError) failures", async () => {
    const changePassword = vi.fn().mockRejectedValue(new Error("boom"))
    const service = createProfileService({
      auth: { updateUser: vi.fn(), changePassword, changeEmail: vi.fn() },
    })

    await expect(
      service.changePassword({ currentPassword: "a", newPassword: "b", headers }),
    ).rejects.toThrow("boom")
  })
})

describe("profileService.changeEmail", () => {
  const headers = new Headers()

  it("forwards the new email to the gateway on success", async () => {
    const changeEmail = vi.fn().mockResolvedValue(undefined)
    const service = createProfileService({
      auth: { updateUser: vi.fn(), changePassword: vi.fn(), changeEmail },
    })

    const result = await service.changeEmail({ newEmail: "new@example.com", headers })

    expect(result).toEqual({ ok: true, value: undefined })
    expect(changeEmail).toHaveBeenCalledWith({ newEmail: "new@example.com", headers })
  })

  it("normalizes an APIError to a Result error carrying its code", async () => {
    const changeEmail = vi
      .fn()
      .mockRejectedValue(new APIError("BAD_REQUEST", { code: "SOME_CODE", message: "no" }))
    const service = createProfileService({
      auth: { updateUser: vi.fn(), changePassword: vi.fn(), changeEmail },
    })

    const result = await service.changeEmail({ newEmail: "new@example.com", headers })

    expect(result).toEqual({ ok: false, error: { code: "SOME_CODE" } })
  })

  it("rethrows unexpected (non-APIError) failures", async () => {
    const changeEmail = vi.fn().mockRejectedValue(new Error("boom"))
    const service = createProfileService({
      auth: { updateUser: vi.fn(), changePassword: vi.fn(), changeEmail },
    })

    await expect(service.changeEmail({ newEmail: "new@example.com", headers })).rejects.toThrow(
      "boom",
    )
  })
})
