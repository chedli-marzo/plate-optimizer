// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import { toast } from "sonner"

import { DeleteConfirmedPartButton } from "./delete-confirmed-part-button"

/**
 * FT-040 · R6 · C3. The delete button opens a confirm dialog and, on confirm, calls the injected
 * action with `{ projectId, id }`; an error result is a toast and leaves the row in place.
 */
const PROJECT = "clh1234567890abcdefghijkl"
const toastError = vi.mocked(toast.error)

const open = () => fireEvent.click(screen.getByText("confirmed.delete"))
const confirm = () => fireEvent.click(screen.getByText("confirmed.deleteConfirm.confirm"))

afterEach(cleanup)

describe("DeleteConfirmedPartButton", () => {
  it("calls the action with { projectId, id } on confirm", async () => {
    const action = vi.fn(async () => ({ ok: true as const }))
    render(<DeleteConfirmedPartButton projectId={PROJECT} id="cp_1" action={action} />)

    open()
    confirm()

    await waitFor(() => expect(action).toHaveBeenCalledWith({ projectId: PROJECT, id: "cp_1" }))
    expect(toastError).not.toHaveBeenCalled()
  })

  it("toasts the mapped error key when the action fails", async () => {
    const action = vi.fn(async () => ({ ok: false as const, error: "errors.notFound" }))
    render(<DeleteConfirmedPartButton projectId={PROJECT} id="cp_1" action={action} />)

    open()
    confirm()

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("errors.notFound"))
  })

  it("does not call the action until confirmed", () => {
    const action = vi.fn(async () => ({ ok: true as const }))
    render(<DeleteConfirmedPartButton projectId={PROJECT} id="cp_1" action={action} />)

    open()

    expect(action).not.toHaveBeenCalled()
  })
})
