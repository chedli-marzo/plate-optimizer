import type { ProjectStatus } from "@/server/db"

/**
 * Nesting readiness gate (FT-060 · R5) — pure, no I/O. A project can run (or **re-run**) nesting once it
 * has confirmed parts, i.e. its status is at or past `PARTS_READY`. `NESTED`/`REPORT_READY` stay nestable
 * so a re-nest is always allowed (immutable history — the parent's no-dedup rule); `DRAFT`/
 * `FILES_UPLOADED` are not (no confirmed parts yet). The UI uses this to gate the Nest control; the
 * service is still the authority (`NOT_READY` when there are zero confirmed parts).
 */
const NESTABLE: readonly ProjectStatus[] = ["PARTS_READY", "NESTED", "REPORT_READY"]

export const canNest = (status: ProjectStatus): boolean => NESTABLE.includes(status)
