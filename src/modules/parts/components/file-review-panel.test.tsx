// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"

vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }))
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import { toast } from "sonner"

import { FileReviewPanel, type ParseResult } from "./file-review-panel"

/**
 * FT-040 · R6 · C4. The panel owns the parse trigger + transient warnings: a successful parse renders
 * the warnings list + a summary toast; an error toasts; the button is disabled while PARSING and its
 * label reflects the file status; a FAILED file shows its parseError message.
 */
const PROJECT = "clh1234567890abcdefghijkl"
const toastError = vi.mocked(toast.error)
const toastSuccess = vi.mocked(toast.success)

const badge = <span data-testid="badge" />

afterEach(cleanup)

describe("FileReviewPanel", () => {
  it("labels the button by status", () => {
    const { rerender } = render(
      <FileReviewPanel
        projectId={PROJECT}
        fileId="f1"
        fileName="a.dxf"
        status="UPLOADED"
        parseError={null}
        statusBadge={badge}
        action={vi.fn()}
      />,
    )
    expect(screen.getByRole("button", { name: "parse.parse" })).toBeTruthy()

    rerender(
      <FileReviewPanel
        projectId={PROJECT}
        fileId="f1"
        fileName="a.dxf"
        status="PARSED"
        parseError={null}
        statusBadge={badge}
        action={vi.fn()}
      />,
    )
    expect(screen.getByRole("button", { name: "parse.reparse" })).toBeTruthy()
  })

  it("disables the button and shows Parsing… while PARSING", () => {
    render(
      <FileReviewPanel
        projectId={PROJECT}
        fileId="f1"
        fileName="a.dxf"
        status="PARSING"
        parseError={null}
        statusBadge={badge}
        action={vi.fn()}
      />,
    )
    const button = screen.getByRole("button", { name: "parse.parsing" }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
  })

  it("renders the parseError message for a FAILED file", () => {
    render(
      <FileReviewPanel
        projectId={PROJECT}
        fileId="f1"
        fileName="a.dxf"
        status="FAILED"
        parseError="UNREADABLE"
        statusBadge={badge}
        action={vi.fn()}
      />,
    )
    expect(screen.getByRole("alert").textContent).toBe("parts.parseError.unreadable")
  })

  it("falls back to the generic error for an unknown FAILED token", () => {
    render(
      <FileReviewPanel
        projectId={PROJECT}
        fileId="f1"
        fileName="a.dxf"
        status="FAILED"
        parseError="SOMETHING_ELSE"
        statusBadge={badge}
        action={vi.fn()}
      />,
    )
    expect(screen.getByRole("alert").textContent).toBe("errors.generic")
  })

  it("renders warnings + a summary toast on a successful parse", async () => {
    const action = vi.fn<() => Promise<ParseResult>>(async () => ({
      ok: true,
      detected: [{}, {}],
      warnings: [{ code: "OPEN_LOOP", handle: "H1" }],
    }))
    render(
      <FileReviewPanel
        projectId={PROJECT}
        fileId="f1"
        fileName="a.dxf"
        status="UPLOADED"
        parseError={null}
        statusBadge={badge}
        action={action}
      />,
    )

    fireEvent.click(screen.getByRole("button", { name: "parse.parse" }))

    await waitFor(() => expect(action).toHaveBeenCalledWith({ projectId: PROJECT, fileId: "f1" }))
    expect(toastSuccess).toHaveBeenCalledWith("parse.summary")
    expect(screen.getByText("parts.warning.openLoop")).toBeTruthy()
  })

  it("toasts the mapped error when the parse action fails", async () => {
    const action = vi.fn<() => Promise<ParseResult>>(async () => ({
      ok: false,
      error: "errors.alreadyParsing",
    }))
    render(
      <FileReviewPanel
        projectId={PROJECT}
        fileId="f1"
        fileName="a.dxf"
        status="UPLOADED"
        parseError={null}
        statusBadge={badge}
        action={action}
      />,
    )

    fireEvent.click(screen.getByRole("button", { name: "parse.parse" }))

    await waitFor(() => expect(toastError).toHaveBeenCalledWith("errors.alreadyParsing"))
  })
})
