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
    const service = createProfileService({ auth: { updateUser } })

    const result = await service.updateName({ name: "Ada Lovelace", headers })

    expect(result).toEqual({ ok: true, value: undefined })
    expect(updateUser).toHaveBeenCalledWith({ name: "Ada Lovelace", headers })
  })

  it("normalizes a Better Auth APIError to a Result error carrying its code", async () => {
    const updateUser = vi
      .fn()
      .mockRejectedValue(new APIError("BAD_REQUEST", { code: "SOME_CODE", message: "nope" }))
    const service = createProfileService({ auth: { updateUser } })

    const result = await service.updateName({ name: "x", headers })

    expect(result).toEqual({ ok: false, error: { code: "SOME_CODE" } })
  })

  it("rethrows unexpected (non-APIError) failures for the caller to handle", async () => {
    const updateUser = vi.fn().mockRejectedValue(new Error("network down"))
    const service = createProfileService({ auth: { updateUser } })

    await expect(service.updateName({ name: "Ada", headers })).rejects.toThrow("network down")
  })
})
