// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))
const push = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }))
const toastError = vi.fn()
vi.mock("sonner", () => ({ toast: { error: (...args: unknown[]) => toastError(...args) } }))

import { ProjectLifecycleActions } from "./project-lifecycle-actions"
import { PROJECT_ROUTES } from "@/modules/projects/constants/project-routes"

/**
 * FT-020 · R6 · C2. The dropdown surfaces exactly the actions the server said are available;
 * a confirm dialog gates each mutation. Delete navigates to the list; a rejected action toasts
 * and never navigates. (Radix needs a few jsdom shims — pointer capture + scrollIntoView.)
 */
const A_CUID = "clh1234567890abcdefghijkl"

beforeAll(() => {
  Element.prototype.hasPointerCapture = vi.fn(() => false)
  Element.prototype.setPointerCapture = vi.fn()
  Element.prototype.releasePointerCapture = vi.fn()
  Element.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const noop = vi.fn()
const props = (available: { archive: boolean; restore: boolean; delete: boolean }) => ({
  id: A_CUID,
  available,
  archiveAction: noop,
  restoreAction: noop,
  deleteAction: noop,
})

describe("ProjectLifecycleActions", () => {
  it("renders nothing when no action is available", () => {
    const { container } = render(
      <ProjectLifecycleActions {...props({ archive: false, restore: false, delete: false })} />,
    )
    expect(container.firstChild).toBeNull()
  })

  it("shows only the available items (Archive + Delete, not Restore)", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 })
    render(<ProjectLifecycleActions {...props({ archive: true, restore: false, delete: true })} />)

    await user.click(screen.getByRole("button", { name: "overview.actions.trigger" }))

    expect(await screen.findByRole("menuitem", { name: "overview.actions.archive" })).toBeTruthy()
    expect(screen.getByRole("menuitem", { name: "overview.actions.delete" })).toBeTruthy()
    expect(screen.queryByRole("menuitem", { name: "overview.actions.restore" })).toBeNull()
  })

  it("confirms delete → runs the delete action and navigates to the list", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 })
    const deleteAction = vi.fn().mockResolvedValue({ ok: true })
    render(
      <ProjectLifecycleActions
        {...props({ archive: false, restore: false, delete: true })}
        deleteAction={deleteAction}
      />,
    )

    await user.click(screen.getByRole("button", { name: "overview.actions.trigger" }))
    await user.click(await screen.findByRole("menuitem", { name: "overview.actions.delete" }))
    await user.click(await screen.findByRole("button", { name: "overview.confirm.delete.confirm" }))

    expect(deleteAction).toHaveBeenCalledWith({ id: A_CUID })
    await waitFor(() => expect(push).toHaveBeenCalledWith(PROJECT_ROUTES.list))
  })

  it("archive success does not navigate (segment refreshes in place)", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 })
    const archiveAction = vi.fn().mockResolvedValue({ ok: true })
    render(
      <ProjectLifecycleActions
        {...props({ archive: true, restore: false, delete: false })}
        archiveAction={archiveAction}
      />,
    )

    await user.click(screen.getByRole("button", { name: "overview.actions.trigger" }))
    await user.click(await screen.findByRole("menuitem", { name: "overview.actions.archive" }))
    await user.click(
      await screen.findByRole("button", { name: "overview.confirm.archive.confirm" }),
    )

    await waitFor(() => expect(archiveAction).toHaveBeenCalledWith({ id: A_CUID }))
    expect(push).not.toHaveBeenCalled()
  })

  it("toasts the error key and does not navigate when the action fails", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 })
    const deleteAction = vi.fn().mockResolvedValue({ ok: false, error: "errors.notFound" })
    render(
      <ProjectLifecycleActions
        {...props({ archive: false, restore: false, delete: true })}
        deleteAction={deleteAction}
      />,
    )

    await user.click(screen.getByRole("button", { name: "overview.actions.trigger" }))
    await user.click(await screen.findByRole("menuitem", { name: "overview.actions.delete" }))
    await user.click(await screen.findByRole("button", { name: "overview.confirm.delete.confirm" }))

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("errors.notFound"))
    expect(push).not.toHaveBeenCalled()
  })
})
