// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import { toast } from "sonner"

import { FileUpload } from "./file-upload"

/**
 * FT-030 · R6 · C2. The dropzone's contract: client pre-checks (ext/size/count) reject files
 * **before** the action is called (UX only); a valid batch calls the injected action with a
 * `FormData` of the files; server-side rejections merge into the same inline list; a whole-request
 * failure is a toast. The action seam is a `vi.fn` — no network, no service.
 */
const LIMITS = { maxBytes: 100, maxFiles: 2 }
const PROJECT = "clh1234567890abcdefghijkl"

const dxf = (name: string, size = 10) =>
  new File(["x".repeat(size)], name, { type: "application/dxf" })

const toastError = vi.mocked(toast.error)

const getInput = () => document.querySelector('input[type="file"]') as HTMLInputElement
const select = (files: File[]) => fireEvent.change(getInput(), { target: { files } })

afterEach(cleanup)

describe("FileUpload", () => {
  it("rejects a non-.dxf file in the client pre-check without calling the action", () => {
    const action = vi.fn()
    render(<FileUpload projectId={PROJECT} action={action} limits={LIMITS} />)

    select([dxf("notes.txt")])

    expect(action).not.toHaveBeenCalled()
    expect(screen.getByText("dropzone.rejectedTitle")).toBeTruthy()
    expect(document.body.textContent).toContain("reasons.extension")
  })

  it("rejects an oversize file in the pre-check (reason tooLarge)", () => {
    const action = vi.fn()
    render(<FileUpload projectId={PROJECT} action={action} limits={LIMITS} />)

    select([dxf("big.dxf", 200)])

    expect(action).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain("reasons.tooLarge")
  })

  it("rejects an empty file in the pre-check (reason empty)", () => {
    const action = vi.fn()
    render(<FileUpload projectId={PROJECT} action={action} limits={LIMITS} />)

    select([dxf("blank.dxf", 0)])

    expect(action).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain("reasons.empty")
  })

  it("toasts and aborts when the selection exceeds the file-count cap", () => {
    const action = vi.fn()
    render(<FileUpload projectId={PROJECT} action={action} limits={LIMITS} />)

    select([dxf("a.dxf"), dxf("b.dxf"), dxf("c.dxf")])

    expect(action).not.toHaveBeenCalled()
    expect(toastError).toHaveBeenCalledWith("errors.tooManyFiles")
  })

  it("submits valid files to the action as FormData and forwards the projectId", async () => {
    const action = vi.fn(async () => ({
      ok: true as const,
      result: { uploaded: [{ id: "id_1", name: "a.dxf", sizeBytes: 10 }], rejected: [] },
    }))
    render(<FileUpload projectId={PROJECT} action={action} limits={LIMITS} />)

    select([dxf("a.dxf")])

    await waitFor(() => expect(action).toHaveBeenCalledOnce())
    const [projectId, formData] = action.mock.calls[0] as unknown as [string, FormData]
    expect(projectId).toBe(PROJECT)
    expect(formData.getAll("files")).toHaveLength(1)
  })

  it("renders server-side rejections returned by the action", async () => {
    const action = vi.fn(async () => ({
      ok: true as const,
      result: {
        uploaded: [],
        rejected: [{ name: "renamed.dxf", reason: "NOT_DXF_CONTENT" as const }],
      },
    }))
    render(<FileUpload projectId={PROJECT} action={action} limits={LIMITS} />)

    select([dxf("renamed.dxf")])

    await waitFor(() => expect(document.body.textContent).toContain("reasons.notDxfContent"))
  })

  it("toasts a whole-request failure", async () => {
    const action = vi.fn(async () => ({ ok: false as const, error: "errors.notFound" }))
    render(<FileUpload projectId={PROJECT} action={action} limits={LIMITS} />)

    select([dxf("a.dxf")])

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("errors.notFound"))
  })
})
