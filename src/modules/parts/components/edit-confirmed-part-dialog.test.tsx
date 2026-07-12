// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import { toast } from "sonner"

import type { ConfirmedPartView } from "../repositories/confirmed-part.repository"
import { EditConfirmedPartDialog, type UpdateResult } from "./edit-confirmed-part-dialog"

/**
 * FT-040 · R6 · C3. The edit dialog preloads the row's fields, submits the changed set (plus ids) to
 * the injected action, toasts + closes on success, and toasts + stays open on error. Geometry never
 * enters the payload (the parent invariant).
 */
const toastError = vi.mocked(toast.error)
const toastSuccess = vi.mocked(toast.success)

const part: ConfirmedPartView = {
  id: "cp_1",
  projectId: "clh1234567890abcdefghijkl",
  originDetectedHandle: "A1",
  polygon: [
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    { x: 10, y: 5 },
  ],
  boundingBox: { minX: 0, minY: 0, maxX: 10, maxY: 5 },
  quantity: 2,
  thickness: 3,
  material: "steel",
  rotation: 0,
  createdAt: new Date("2026-07-04T00:00:00.000Z"),
  updatedAt: new Date("2026-07-04T00:00:00.000Z"),
}

afterEach(cleanup)

describe("EditConfirmedPartDialog", () => {
  it("submits the changed fields + ids and closes on success", async () => {
    const action = vi.fn<(input: Record<string, unknown>) => Promise<UpdateResult>>(async () => ({
      ok: true as const,
    }))
    render(<EditConfirmedPartDialog part={part} action={action} />)

    fireEvent.click(screen.getByText("confirmed.edit"))
    fireEvent.change(screen.getByLabelText("confirm.fields.quantity"), { target: { value: "5" } })
    fireEvent.click(screen.getByText("edit.submit"))

    await waitFor(() =>
      expect(action).toHaveBeenCalledWith({
        projectId: part.projectId,
        id: "cp_1",
        quantity: 5,
        thickness: 3,
        material: "steel",
        rotation: 0,
      }),
    )
    const payload = action.mock.calls[0]![0]
    expect(payload).not.toHaveProperty("polygon")
    expect(payload).not.toHaveProperty("boundingBox")

    expect(toastSuccess).toHaveBeenCalledWith("edit.success")
    await waitFor(() => expect(screen.queryByText("edit.submit")).toBeNull())
  })

  it("toasts the error and stays open when the action fails", async () => {
    const action = vi.fn(async () => ({ ok: false as const, error: "errors.notFound" }))
    render(<EditConfirmedPartDialog part={part} action={action} />)

    fireEvent.click(screen.getByText("confirmed.edit"))
    fireEvent.click(screen.getByText("edit.submit"))

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("errors.notFound"))
    expect(screen.getByText("edit.submit")).toBeTruthy()
  })
})
