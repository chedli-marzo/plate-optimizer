import type { ReportErrorCode } from "./report.service"

/**
 * Presentation for each {@link ReportErrorCode} (FT-080 · R2) — the single source the transport reads:
 * `.status` for the HTTP response, `.key` for an i18n message under the `reports` namespace. Mirrors
 * `nestingErrorPresentation`. **Non-enumerating:** `NOT_FOUND` covers missing == foreign, so the route
 * never reveals whether a foreign job exists. `NOT_READY → 409` (the job isn't `DONE`, nothing to report).
 */
export const reportErrorPresentation = {
  NOT_FOUND: { status: 404, key: "errors.notFound" },
  NOT_READY: { status: 409, key: "errors.notReady" },
  UPGRADE_REQUIRED: { status: 403, key: "errors.upgradeRequired" },
  INTERNAL: { status: 500, key: "errors.generic" },
} satisfies Record<ReportErrorCode, { status: number; key: string }>
