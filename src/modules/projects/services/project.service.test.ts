import { beforeEach, describe, expect, it, vi } from "vitest"

import type { DbError, Project } from "@/server/db"
import { err, isOk, ok } from "@/server/result"

import type { ProjectRepository } from "../repositories/project.repository"
import { createProjectService } from "./project.service"

/**
 * Unit tests for {@link createProjectService} (FT-020 · R2). The repository is mocked and
 * the clock is fixed, so these assert the service contract only: the ownership policy
 * (foreign == missing == `NOT_FOUND`, no existence leak), the status/lifecycle guards,
 * `DbError → ProjectError` normalization, and `now` injection. Real query behavior +
 * cursor pagination are integration-tested against a migrated DB (R7).
 */

const FIXED_NOW = new Date("2026-07-04T12:00:00.000Z")
const OWNER = "user_owner"

const aProject = (over: Partial<Project> = {}): Project => ({
  id: "proj_1",
  userId: OWNER,
  name: "Bracket batch",
  status: "DRAFT",
  archivedAt: null,
  deletedAt: null,
  createdAt: new Date("2026-07-01T00:00:00.000Z"),
  updatedAt: new Date("2026-07-01T00:00:00.000Z"),
  ...over,
})

/** A mock repo whose every method resolves `ok`; override per test. */
const makeRepo = (over: Partial<ProjectRepository> = {}): ProjectRepository => ({
  create: vi.fn().mockResolvedValue(ok(aProject())),
  count: vi.fn().mockResolvedValue(ok(0)),
  findById: vi.fn().mockResolvedValue(ok(aProject())),
  findMany: vi.fn().mockResolvedValue(ok({ items: [], nextCursor: null })),
  rename: vi.fn().mockResolvedValue(ok(1)),
  archive: vi.fn().mockResolvedValue(ok(1)),
  restore: vi.fn().mockResolvedValue(ok(1)),
  delete: vi.fn().mockResolvedValue(ok(1)),
  updateStatus: vi.fn().mockResolvedValue(ok(1)),
  ...over,
})

const build = (over?: Partial<ProjectRepository>) => {
  const repo = makeRepo(over)
  const service = createProjectService({ repo, now: () => FIXED_NOW })
  return { repo, service }
}

const CONNECTION_ERR: DbError = { code: "CONNECTION", message: "unreachable" }

describe("create", () => {
  it("forwards the session userId (never a client value) and defaults status DRAFT", async () => {
    const { repo, service } = build()

    const result = await service.create(OWNER, { name: "New job" })

    expect(repo.create).toHaveBeenCalledWith({ userId: OWNER, name: "New job" })
    expect(isOk(result)).toBe(true)
    if (isOk(result)) expect(result.value.status).toBe("DRAFT")
  })

  it("maps a DbError to INTERNAL for infra failures", async () => {
    const { service } = build({ create: vi.fn().mockResolvedValue(err(CONNECTION_ERR)) })

    const result = await service.create(OWNER, { name: "x" })

    expect(result).toEqual({ ok: false, error: { code: "INTERNAL", cause: undefined } })
  })
})

// The central security guarantee: a foreign or missing project is indistinguishable —
// both surface as NOT_FOUND across every single-entity method, never a 403 / existence leak.
describe("ownership — foreign or missing project", () => {
  const missing = () => build({ findById: vi.fn().mockResolvedValue(ok(null)) })

  it("get → NOT_FOUND", async () => {
    const { service } = missing()
    expect(await service.get(OWNER, "proj_x")).toEqual({ ok: false, error: { code: "NOT_FOUND" } })
  })

  it("rename → NOT_FOUND and never writes", async () => {
    const { repo, service } = missing()
    expect(await service.rename(OWNER, "proj_x", "y")).toEqual({
      ok: false,
      error: { code: "NOT_FOUND" },
    })
    expect(repo.rename).not.toHaveBeenCalled()
  })

  it("archive / restore / delete / advanceStatus → NOT_FOUND and never write", async () => {
    for (const call of [
      (s: ReturnType<typeof build>["service"]) => s.archive(OWNER, "proj_x"),
      (s: ReturnType<typeof build>["service"]) => s.restore(OWNER, "proj_x"),
      (s: ReturnType<typeof build>["service"]) => s.delete(OWNER, "proj_x"),
      (s: ReturnType<typeof build>["service"]) =>
        s.advanceStatus(OWNER, "proj_x", "FILES_UPLOADED"),
    ]) {
      const { repo, service } = missing()
      expect(await call(service)).toEqual({ ok: false, error: { code: "NOT_FOUND" } })
      expect(repo.archive).not.toHaveBeenCalled()
      expect(repo.restore).not.toHaveBeenCalled()
      expect(repo.delete).not.toHaveBeenCalled()
      expect(repo.updateStatus).not.toHaveBeenCalled()
    }
  })
})

describe("advanceStatus", () => {
  it("writes a legal forward transition through repo.updateStatus", async () => {
    const { repo, service } = build({
      findById: vi.fn().mockResolvedValue(ok(aProject({ status: "DRAFT" }))),
    })

    const result = await service.advanceStatus(OWNER, "proj_1", "FILES_UPLOADED")

    expect(isOk(result)).toBe(true)
    expect(repo.updateStatus).toHaveBeenCalledWith({
      id: "proj_1",
      userId: OWNER,
      status: "FILES_UPLOADED",
    })
  })

  it("rejects an illegal transition with INVALID_TRANSITION and never writes", async () => {
    const { repo, service } = build({
      findById: vi.fn().mockResolvedValue(ok(aProject({ status: "DRAFT" }))),
    })

    const result = await service.advanceStatus(OWNER, "proj_1", "NESTED")

    expect(result).toEqual({ ok: false, error: { code: "INVALID_TRANSITION" } })
    expect(repo.updateStatus).not.toHaveBeenCalled()
  })
})

describe("lifecycle guards", () => {
  it("archive rejects an already-archived project (INVALID_LIFECYCLE) and never writes", async () => {
    const { repo, service } = build({
      findById: vi.fn().mockResolvedValue(ok(aProject({ archivedAt: FIXED_NOW }))),
    })

    const result = await service.archive(OWNER, "proj_1")

    expect(result).toEqual({ ok: false, error: { code: "INVALID_LIFECYCLE" } })
    expect(repo.archive).not.toHaveBeenCalled()
  })

  it("archive stamps archivedAt with the injected clock", async () => {
    const { repo, service } = build()

    await service.archive(OWNER, "proj_1")

    expect(repo.archive).toHaveBeenCalledWith({
      id: "proj_1",
      userId: OWNER,
      archivedAt: FIXED_NOW,
    })
  })

  it("restore rejects an active (not-archived) project", async () => {
    const { repo, service } = build() // default fixture is active

    const result = await service.restore(OWNER, "proj_1")

    expect(result).toEqual({ ok: false, error: { code: "INVALID_LIFECYCLE" } })
    expect(repo.restore).not.toHaveBeenCalled()
  })

  it("delete stamps deletedAt with the injected clock", async () => {
    const { repo, service } = build()

    await service.delete(OWNER, "proj_1")

    expect(repo.delete).toHaveBeenCalledWith({ id: "proj_1", userId: OWNER, deletedAt: FIXED_NOW })
  })
})

describe("write races", () => {
  it("maps a 0-rows-affected write to NOT_FOUND (row left scope mid-flight)", async () => {
    const { service } = build({ rename: vi.fn().mockResolvedValue(ok(0)) })

    const result = await service.rename(OWNER, "proj_1", "y")

    expect(result).toEqual({ ok: false, error: { code: "NOT_FOUND" } })
  })
})

describe("list", () => {
  it("forwards filter/cursor/limit and passes nextCursor through", async () => {
    const items = [aProject()]
    const { repo, service } = build({
      findMany: vi.fn().mockResolvedValue(ok({ items, nextCursor: "CURSOR_2" })),
    })

    const result = await service.list(OWNER, { filter: "active", cursor: "CURSOR_1", limit: 20 })

    expect(repo.findMany).toHaveBeenCalledWith({
      userId: OWNER,
      filter: "active",
      cursor: "CURSOR_1",
      limit: 20,
    })
    expect(result).toEqual({ ok: true, value: { items, nextCursor: "CURSOR_2" } })
  })

  // A tampered ?cursor= is client input, not a server fault — 400, never 500.
  it("maps a repo malformed-cursor signal to INVALID_CURSOR (not INTERNAL)", async () => {
    const { service } = build({
      findMany: vi
        .fn()
        .mockResolvedValue(err({ code: "INVALID_CURSOR", message: "malformed cursor" })),
    })

    const result = await service.list(OWNER, { filter: "active", cursor: "garbage", limit: 20 })

    expect(result).toEqual({
      ok: false,
      error: {
        code: "INVALID_CURSOR",
        cause: { code: "INVALID_CURSOR", message: "malformed cursor" },
      },
    })
  })
})

beforeEach(() => {
  vi.clearAllMocks()
})
