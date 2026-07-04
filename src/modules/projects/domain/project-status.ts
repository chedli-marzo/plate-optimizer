import type { ProjectStatus } from "@/server/db"

/**
 * Project status + lifecycle state machine (FT-020 · R2).
 *
 * Pure domain logic — **no I/O, no framework, no Prisma client**. It answers only
 * "is this move legal?"; the caller (`ProjectService`) performs the write and maps a
 * `false` to `INVALID_TRANSITION` / `INVALID_LIFECYCLE`. `advanceStatus` is the sole
 * status writer in the system (architectural invariant — see § Domain Model in
 * docs/features/02-projects/02-projects.md); every workflow feature (FT-030/040/060/080)
 * routes its status change through it, which consults `canTransition` here.
 *
 * Two orthogonal axes:
 *  - **status** — the forward-only workflow (`DRAFT → … → REPORT_READY`).
 *  - **lifecycle** — `archivedAt` (reversible) + `deletedAt` (terminal soft delete),
 *    independent of status and of each other.
 */

/**
 * The workflow order. Index in this array defines "forward": a move is legal iff `to`
 * sits exactly one step after `from`. Regeneration stays at `REPORT_READY` (a state, not
 * an event), so no self-loop is needed.
 */
const STATUS_ORDER: readonly ProjectStatus[] = [
  "DRAFT",
  "FILES_UPLOADED",
  "PARTS_READY",
  "NESTED",
  "REPORT_READY",
] as const

/**
 * Legal status move: **forward-only, exactly one step**. Same-state and backward moves
 * are rejected (a no-op status write is a caller bug, not a transition). Unknown states
 * (`indexOf === -1`) are rejected defensively.
 */
export function canTransition(from: ProjectStatus, to: ProjectStatus): boolean {
  const fromIndex = STATUS_ORDER.indexOf(from)
  const toIndex = STATUS_ORDER.indexOf(to)
  if (fromIndex === -1 || toIndex === -1) return false
  return toIndex === fromIndex + 1
}

/**
 * The lifecycle-relevant slice of a project. Deliberately structural (not the full
 * generated `Project`) so the domain stays decoupled from Prisma's model shape and the
 * guards can be unit-tested with plain objects.
 */
export interface ProjectLifecycle {
  readonly archivedAt: Date | null
  readonly deletedAt: Date | null
}

/** A project is **active** when neither lifecycle timestamp is set. */
export function isActive(p: ProjectLifecycle): boolean {
  return p.archivedAt === null && p.deletedAt === null
}

/** Archive is allowed only for an active project (not already archived, not deleted). */
export function canArchive(p: ProjectLifecycle): boolean {
  return isActive(p)
}

/** Restore is allowed only for an archived, not-deleted project. */
export function canRestore(p: ProjectLifecycle): boolean {
  return p.archivedAt !== null && p.deletedAt === null
}

/** Delete (soft) is allowed for anything not already deleted — independent of archive. */
export function canDelete(p: ProjectLifecycle): boolean {
  return p.deletedAt === null
}
