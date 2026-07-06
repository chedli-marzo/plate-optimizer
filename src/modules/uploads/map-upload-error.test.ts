import { describe, expect, it } from "vitest"

import { uploadErrorPresentation } from "./map-upload-error"

describe("uploadErrorPresentation", () => {
  it("maps each code to a status + i18n key", () => {
    expect(uploadErrorPresentation.NOT_FOUND.status).toBe(404)
    expect(uploadErrorPresentation.TOO_MANY_FILES.status).toBe(400)
    expect(uploadErrorPresentation.NO_FILES.status).toBe(400)
    expect(uploadErrorPresentation.INTERNAL.status).toBe(500)
  })

  it("every entry carries a non-empty i18n key", () => {
    for (const { key } of Object.values(uploadErrorPresentation)) {
      expect(key).toMatch(/^errors\./)
    }
  })
})
