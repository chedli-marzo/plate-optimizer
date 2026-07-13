import type { ProjectErrorCode } from "./services/project.service"

/**
 * Presentation for each {@link ProjectErrorCode} (FT-020 · R4) — the **single** source of
 * truth both transports read: API routes take `.status` (HTTP), Server Actions take `.key`
 * (an i18n key under the `projects` namespace, resolved via `useTranslations("projects")`).
 * One map instead of parallel `status`/`key` functions, so the two can never drift.
 *
 * `satisfies Record<ProjectErrorCode, …>` makes a new error code fail to compile until it
 * has a presentation here. **Non-enumerating:** `NOT_FOUND` covers *missing == foreign*, so
 * a route/action never reveals whether a foreign project exists.
 */
export const projectErrorPresentation = {
  NOT_FOUND: { status: 404, key: "errors.notFound" },
  INVALID_CURSOR: { status: 400, key: "errors.invalidCursor" },
  INVALID_TRANSITION: { status: 409, key: "errors.invalidTransition" },
  INVALID_LIFECYCLE: { status: 409, key: "errors.invalidLifecycle" },
  CONFLICT: { status: 409, key: "errors.conflict" },
  QUOTA_EXCEEDED: { status: 403, key: "errors.quotaExceeded" },
  INTERNAL: { status: 500, key: "errors.generic" },
} satisfies Record<ProjectErrorCode, { status: number; key: string }>
