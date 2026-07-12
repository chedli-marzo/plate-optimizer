import { describe, expect, it } from "vitest"

import { reportErrorPresentation } from "./map-report-error"

describe("reportErrorPresentation", () => {
  it("maps each code to its HTTP status + i18n key", () => {
    expect(reportErrorPresentation.NOT_FOUND).toEqual({ status: 404, key: "errors.notFound" })
    expect(reportErrorPresentation.NOT_READY).toEqual({ status: 409, key: "errors.notReady" })
    expect(reportErrorPresentation.INTERNAL).toEqual({ status: 500, key: "errors.generic" })
  })
})
