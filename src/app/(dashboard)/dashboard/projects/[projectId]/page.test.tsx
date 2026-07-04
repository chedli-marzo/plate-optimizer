// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

import type { ServerSession } from "@/server/auth/session"
import { requireUser } from "@/server/auth/session"
import { projectService } from "@/server/di"
import { notFound } from "next/navigation"
import { err, ok } from "@/server/result"
import type { Project } from "@/server/db"

/**
 * FT-020 · R6 · C1. The two load-bearing control-flow branches of the overview page:
 * ownership/absence collapses to `notFound()` (non-cuid, foreign, missing — all identical),
 * and a real backend failure (`INTERNAL`) renders an inline error rather than a 404. The
 * service + framework seams are mocked; the child components are stubbed so the test stays
 * on the page's routing decisions.
 */

vi.mock("@/server/auth/session", () => ({ requireUser: vi.fn() }))
vi.mock("@/server/di", () => ({ projectService: { get: vi.fn() } }))
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND")
  }),
}))
vi.mock("next-intl/server", () => ({
  getTranslations: vi.fn(async () => (key: string) => key),
  getFormatter: vi.fn(async () => ({ dateTime: () => "1 Jan 2026" })),
}))
vi.mock("@/modules/projects/components/project-status-badge", () => ({
  ProjectStatusBadge: () => <span data-testid="badge" />,
}))
vi.mock("@/modules/projects/components/status-stepper", () => ({
  StatusStepper: () => <div data-testid="stepper" />,
}))
vi.mock("@/modules/projects/components/rename-project-field", () => ({
  RenameProjectField: ({ name }: { name: string }) => <h1>{name}</h1>,
}))
vi.mock("@/modules/projects/components/project-lifecycle-actions", () => ({
  ProjectLifecycleActions: () => <div data-testid="actions" />,
}))

const { default: ProjectOverviewPage } = await import("./page")

const A_CUID = "clh1234567890abcdefghijkl"
const authedSession = {
  user: { id: "user_1", email: "ada@example.com" },
  session: { id: "session_1" },
} as unknown as NonNullable<ServerSession>

const aProject: Project = {
  id: A_CUID,
  userId: "user_1",
  name: "Bracket batch",
  status: "DRAFT",
  archivedAt: null,
  deletedAt: null,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-01-01T00:00:00Z"),
}

const requireUserMock = vi.mocked(requireUser)
const get = vi.mocked(projectService.get)
const notFoundMock = vi.mocked(notFound)

beforeEach(() => {
  requireUserMock.mockResolvedValue(authedSession)
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("ProjectOverviewPage", () => {
  it("calls notFound() on a non-cuid projectId — before touching the service", async () => {
    await expect(
      ProjectOverviewPage({ params: Promise.resolve({ projectId: "not-a-cuid" }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND")

    expect(notFoundMock).toHaveBeenCalledOnce()
    expect(get).not.toHaveBeenCalled()
  })

  it("calls notFound() when the service returns NOT_FOUND (missing or foreign)", async () => {
    get.mockResolvedValue(err({ code: "NOT_FOUND" }))

    await expect(
      ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }),
    ).rejects.toThrow("NEXT_NOT_FOUND")

    expect(get).toHaveBeenCalledWith("user_1", A_CUID)
    expect(notFoundMock).toHaveBeenCalledOnce()
  })

  it("renders an inline error on INTERNAL — not a 404", async () => {
    get.mockResolvedValue(err({ code: "INTERNAL" }))

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.getByRole("alert").textContent).toBe("errors.generic")
    expect(notFoundMock).not.toHaveBeenCalled()
  })

  it("renders the overview when the project loads", async () => {
    get.mockResolvedValue(ok(aProject))

    render(await ProjectOverviewPage({ params: Promise.resolve({ projectId: A_CUID }) }))

    expect(screen.getByRole("heading", { name: "Bracket batch" })).toBeTruthy()
    expect(screen.getByTestId("stepper")).toBeTruthy()
    expect(notFoundMock).not.toHaveBeenCalled()
  })
})
