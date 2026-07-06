import { afterEach, describe, expect, it, vi } from "vitest"

// Mock the Better Auth instance so the heavy server module (env, prisma, resend) never loads;
// requireUser's real validation (toSafeInternalPath) still runs against the mocked session.
const getSession = vi.fn()
vi.mock("@/server/auth/auth", () => ({ auth: { api: { getSession: () => getSession() } } }))

// redirect() throws in Next; emulate that so control stops at the guard.
const redirectMock = vi.fn((url: string): never => {
  throw new Error(`REDIRECT:${url}`)
})
vi.mock("next/navigation", () => ({ redirect: (url: string) => redirectMock(url) }))

let pathnameHeader: string | null = "/dashboard"
vi.mock("next/headers", () => ({
  headers: () => ({ get: (key: string) => (key === "x-pathname" ? pathnameHeader : null) }),
}))

const DashboardLayout = (await import("./layout")).default

afterEach(() => {
  vi.clearAllMocks()
  pathnameHeader = "/dashboard"
})

describe("(dashboard) layout guard", () => {
  it("redirects to /login with the intended path when there is no session", async () => {
    getSession.mockResolvedValue(null)
    await expect(DashboardLayout({ children: "content" })).rejects.toThrow(
      "REDIRECT:/login?next=%2Fdashboard",
    )
    expect(redirectMock).toHaveBeenCalledWith("/login?next=%2Fdashboard")
  })

  it("renders children when a session exists", async () => {
    getSession.mockResolvedValue({ user: { id: "u1" }, session: { id: "s1" } })
    const result = await DashboardLayout({ children: "content" })
    expect(redirectMock).not.toHaveBeenCalled()
    expect(result).toBeTruthy()
  })

  it("ignores a spoofed x-pathname header — redirects to /login with no next", async () => {
    getSession.mockResolvedValue(null)
    pathnameHeader = "https://evil.com"
    await expect(DashboardLayout({ children: "content" })).rejects.toThrow("REDIRECT:/login")
    expect(redirectMock).toHaveBeenCalledWith("/login")
  })
})
