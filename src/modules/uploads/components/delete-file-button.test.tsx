// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import { toast } from "sonner"

import { DeleteFileButton } from "./delete-file-button"

/**
 * FT-030 · R6 · C2. The delete button opens a confirm dialog and, on confirm, calls the injected
 * action with `(projectId, fileId)`; an error result is a toast; the action seam is a `vi.fn`.
 */
const PROJECT = "clh1234567890abcdefghijkl"
const toastError = vi.mocked(toast.error)

const open = () => fireEvent.click(screen.getByText("delete.label"))
const confirm = () => fireEvent.click(screen.getByText("delete.confirm.confirm"))

afterEach(cleanup)

describe("DeleteFileButton", () => {
  it("calls the action with (projectId, fileId) on confirm", async () => {
    const action = vi.fn(async () => ({ ok: true as const }))
    render(
      <DeleteFileButton projectId={PROJECT} fileId="file_1" fileName="a.dxf" action={action} />,
    )

    open()
    confirm()

    await waitFor(() => expect(action).toHaveBeenCalledWith(PROJECT, "file_1"))
    expect(toastError).not.toHaveBeenCalled()
  })

  it("toasts the mapped error key when the action fails", async () => {
    const action = vi.fn(async () => ({ ok: false as const, error: "errors.notFound" }))
    render(
      <DeleteFileButton projectId={PROJECT} fileId="file_1" fileName="a.dxf" action={action} />,
    )

    open()
    confirm()

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("errors.notFound"))
  })

  it("does not call the action until confirmed", () => {
    const action = vi.fn(async () => ({ ok: true as const }))
    render(
      <DeleteFileButton projectId={PROJECT} fileId="file_1" fileName="a.dxf" action={action} />,
    )

    open()

    expect(action).not.toHaveBeenCalled()
  })
})
