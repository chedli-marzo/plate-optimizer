// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import { toast } from "sonner"

import { ConfirmPartDialog, type ConfirmResult } from "./confirm-part-dialog"

/**
 * FT-040 · R6 · C2. The confirm dialog submits the validated manufacturing fields (plus the ids) to
 * the injected action; success toasts + closes; an error toasts + keeps the dialog open. Geometry is
 * never in the payload. The action seam is a `vi.fn`.
 */
const PROJECT = "clh1234567890abcdefghijkl"
const toastError = vi.mocked(toast.error)
const toastSuccess = vi.mocked(toast.success)

afterEach(cleanup)

const openAndFill = () => {
  fireEvent.click(screen.getByText("detected.confirm"))
  fireEvent.change(screen.getByLabelText("confirm.fields.thickness"), { target: { value: "5" } })
  fireEvent.change(screen.getByLabelText("confirm.fields.material"), { target: { value: "steel" } })
}

const submit = () => fireEvent.click(screen.getByText("confirm.submit"))

describe("ConfirmPartDialog", () => {
  it("submits the validated fields + ids and closes on success", async () => {
    const action = vi.fn<(input: Record<string, unknown>) => Promise<ConfirmResult>>(async () => ({
      ok: true as const,
      id: "cp_1",
    }))
    render(<ConfirmPartDialog projectId={PROJECT} detectedPartId="dp_1" action={action} />)

    openAndFill()
    submit()

    await waitFor(() =>
      expect(action).toHaveBeenCalledWith({
        projectId: PROJECT,
        detectedPartId: "dp_1",
        quantity: 1,
        thickness: 5,
        material: "steel",
        rotation: 0,
      }),
    )
    // No geometry in the payload.
    const payload = action.mock.calls[0]![0]
    expect(payload).not.toHaveProperty("polygon")
    expect(payload).not.toHaveProperty("boundingBox")

    expect(toastSuccess).toHaveBeenCalledWith("confirm.success")
    await waitFor(() => expect(screen.queryByText("confirm.submit")).toBeNull())
  })

  it("toasts the error and stays open when the action fails", async () => {
    const action = vi.fn(async () => ({ ok: false as const, error: "errors.notFound" }))
    render(<ConfirmPartDialog projectId={PROJECT} detectedPartId="dp_1" action={action} />)

    openAndFill()
    submit()

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("errors.notFound"))
    expect(screen.getByText("confirm.submit")).toBeTruthy()
  })

  it("blocks submit and never calls the action when a field is invalid", async () => {
    const action = vi.fn(async () => ({ ok: true as const, id: "cp_1" }))
    render(<ConfirmPartDialog projectId={PROJECT} detectedPartId="dp_1" action={action} />)

    // Open but leave material empty → schema blocks submit.
    fireEvent.click(screen.getByText("detected.confirm"))
    fireEvent.change(screen.getByLabelText("confirm.fields.thickness"), { target: { value: "5" } })
    submit()

    await waitFor(() => expect(screen.getByText("validation.materialRequired")).toBeTruthy())
    expect(action).not.toHaveBeenCalled()
  })
})
