import { describe, expect, it } from "vitest"

import type { RejectedItem } from "./services/upload.service"
import { uploadReasonKey } from "./map-upload-reason"

describe("uploadReasonKey", () => {
  it("maps every rejection reason to a reasons.* key", () => {
    const reasons: RejectedItem["reason"][] = [
      "EXTENSION",
      "EMPTY",
      "TOO_LARGE",
      "NOT_DXF_CONTENT",
      "STORAGE",
    ]
    expect(reasons.map(uploadReasonKey)).toEqual([
      "reasons.extension",
      "reasons.empty",
      "reasons.tooLarge",
      "reasons.notDxfContent",
      "reasons.storage",
    ])
  })
})
