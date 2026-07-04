// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"

// Isomorphic-style stub: echo the key so we assert wiring, not copy.
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))
const toastError = vi.fn()
vi.mock("sonner", () => ({ toast: { error: (...args: unknown[]) => toastError(...args) } }))

import { RenameProjectField } from "./rename-project-field"

/**
 * FT-020 · R6 · C2. GitHub-style inline rename: view → Edit → Save/Cancel. The action gets
 * `{ id, name }`; success leaves edit mode (the segment refreshes server-side, not here); a
 * rejected action surfaces its i18n key as a toast and keeps the field open.
 */
const A_CUID = "clh1234567890abcdefghijkl"

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe("RenameProjectField", () => {
  it("renders view mode and enters edit mode on Rename", async () => {
    const user = userEvent.setup()
    render(<RenameProjectField id={A_CUID} name="Bracket batch" action={vi.fn()} />)

    expect(screen.getByRole("heading", { name: "Bracket batch" })).toBeTruthy()
    expect(screen.queryByRole("textbox")).toBeNull()

    await user.click(screen.getByRole("button", { name: "overview.rename.edit" }))
    expect(screen.getByRole("textbox", { name: "overview.rename.label" })).toBeTruthy()
  })

  it("submits { id, name } and returns to view mode on success", async () => {
    const user = userEvent.setup()
    const action = vi.fn().mockResolvedValue({ ok: true })
    render(<RenameProjectField id={A_CUID} name="Old" action={action} />)

    await user.click(screen.getByRole("button", { name: "overview.rename.edit" }))
    const input = screen.getByRole("textbox", { name: "overview.rename.label" })
    await user.clear(input)
    await user.type(input, "New name")
    await user.click(screen.getByRole("button", { name: "overview.rename.save" }))

    expect(action).toHaveBeenCalledWith({ id: A_CUID, name: "New name" })
    expect(await screen.findByRole("heading", { name: "Old" })).toBeTruthy()
    expect(screen.queryByRole("textbox")).toBeNull()
    expect(toastError).not.toHaveBeenCalled()
  })

  it("toasts the error key and stays in edit mode when the action fails", async () => {
    const user = userEvent.setup()
    const action = vi.fn().mockResolvedValue({ ok: false, error: "errors.conflict" })
    render(<RenameProjectField id={A_CUID} name="Old" action={action} />)

    await user.click(screen.getByRole("button", { name: "overview.rename.edit" }))
    const input = screen.getByRole("textbox", { name: "overview.rename.label" })
    await user.clear(input)
    await user.type(input, "New name")
    await user.click(screen.getByRole("button", { name: "overview.rename.save" }))

    expect(toastError).toHaveBeenCalledWith("errors.conflict")
    expect(screen.getByRole("textbox", { name: "overview.rename.label" })).toBeTruthy()
  })

  it("cancels back to view mode without calling the action", async () => {
    const user = userEvent.setup()
    const action = vi.fn()
    render(<RenameProjectField id={A_CUID} name="Old" action={action} />)

    await user.click(screen.getByRole("button", { name: "overview.rename.edit" }))
    await user.click(screen.getByRole("button", { name: "overview.rename.cancel" }))

    expect(action).not.toHaveBeenCalled()
    expect(screen.getByRole("heading", { name: "Old" })).toBeTruthy()
  })
})
