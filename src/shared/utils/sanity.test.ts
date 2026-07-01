import { describe, expect, it } from "vitest"

import { getRequestId } from "@/server/observability/request-context"

/**
 * Harness sanity check (FT-000 · R9, Commit 1). Proves the `@/*` alias resolves and
 * the `server-only` shim lets `src/server/**` import under test. Removed once the real
 * suites (Commits 2–3) exist.
 */
describe("test harness", () => {
  it("resolves the @/ alias and the server-only shim", () => {
    expect(getRequestId()).toBeUndefined()
  })
})
