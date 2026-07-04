import { describe, expect, it } from "vitest"

import type { ProjectStatus } from "@/server/db"

import {
  canArchive,
  canDelete,
  canRestore,
  canTransition,
  isActive,
  type ProjectLifecycle,
} from "./project-status"

// Every status, listed literally (no runtime enum import — the value lives in the
// server-only prisma barrel). The `Record<ProjectStatus, true>` below is a compile-time
// guard: add a state to the schema enum and this test stops compiling until it is added
// here too, so the exhaustive matrix can never silently drop a state.
const STATUS_PRESENCE: Record<ProjectStatus, true> = {
  DRAFT: true,
  FILES_UPLOADED: true,
  PARTS_READY: true,
  NESTED: true,
  REPORT_READY: true,
}
const ALL_STATUSES = Object.keys(STATUS_PRESENCE) as ProjectStatus[]

/** The only legal moves: each state to its immediate successor. */
const LEGAL_FORWARD: ReadonlyArray<[ProjectStatus, ProjectStatus]> = [
  ["DRAFT", "FILES_UPLOADED"],
  ["FILES_UPLOADED", "PARTS_READY"],
  ["PARTS_READY", "NESTED"],
  ["NESTED", "REPORT_READY"],
]

const isLegal = (from: ProjectStatus, to: ProjectStatus): boolean =>
  LEGAL_FORWARD.some(([f, t]) => f === from && t === to)

describe("canTransition", () => {
  it("allows each single forward step", () => {
    for (const [from, to] of LEGAL_FORWARD) {
      expect(canTransition(from, to)).toBe(true)
    }
  })

  // Exhaustive matrix: every ordered pair is legal iff it is an immediate forward step.
  // Covers same-state (rejected), backward (rejected), and forward-skip (rejected).
  it("rejects every non-adjacent move across the full matrix", () => {
    for (const from of ALL_STATUSES) {
      for (const to of ALL_STATUSES) {
        expect(canTransition(from, to)).toBe(isLegal(from, to))
      }
    }
  })

  it("rejects same-state moves", () => {
    for (const s of ALL_STATUSES) {
      expect(canTransition(s, s)).toBe(false)
    }
  })

  it("rejects backward moves", () => {
    expect(canTransition("FILES_UPLOADED", "DRAFT")).toBe(false)
    expect(canTransition("REPORT_READY", "NESTED")).toBe(false)
  })

  it("rejects forward skips", () => {
    expect(canTransition("DRAFT", "PARTS_READY")).toBe(false)
    expect(canTransition("DRAFT", "REPORT_READY")).toBe(false)
  })
})

const ACTIVE: ProjectLifecycle = { archivedAt: null, deletedAt: null }
const ARCHIVED: ProjectLifecycle = { archivedAt: new Date("2026-01-01"), deletedAt: null }
const DELETED: ProjectLifecycle = { archivedAt: null, deletedAt: new Date("2026-01-01") }
const ARCHIVED_AND_DELETED: ProjectLifecycle = {
  archivedAt: new Date("2026-01-01"),
  deletedAt: new Date("2026-01-02"),
}

describe("isActive", () => {
  it("is true only when neither timestamp is set", () => {
    expect(isActive(ACTIVE)).toBe(true)
    expect(isActive(ARCHIVED)).toBe(false)
    expect(isActive(DELETED)).toBe(false)
    expect(isActive(ARCHIVED_AND_DELETED)).toBe(false)
  })
})

describe("canArchive", () => {
  it("allows only an active project", () => {
    expect(canArchive(ACTIVE)).toBe(true)
    expect(canArchive(ARCHIVED)).toBe(false)
    expect(canArchive(DELETED)).toBe(false)
    expect(canArchive(ARCHIVED_AND_DELETED)).toBe(false)
  })
})

describe("canRestore", () => {
  it("allows only an archived, not-deleted project", () => {
    expect(canRestore(ARCHIVED)).toBe(true)
    expect(canRestore(ACTIVE)).toBe(false)
    expect(canRestore(DELETED)).toBe(false)
    expect(canRestore(ARCHIVED_AND_DELETED)).toBe(false)
  })
})

describe("canDelete", () => {
  it("allows anything not already deleted, independent of archive", () => {
    expect(canDelete(ACTIVE)).toBe(true)
    expect(canDelete(ARCHIVED)).toBe(true)
    expect(canDelete(DELETED)).toBe(false)
    expect(canDelete(ARCHIVED_AND_DELETED)).toBe(false)
  })
})
