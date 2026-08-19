// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"

// Stub the next-intl hooks (all isomorphic): echo translation keys, a fixed date, a pinned locale
// so `formatBytes` (used for real) is deterministic.
vi.mock("next-intl", () => ({
  useTranslations: () => (key: string) => key,
  useFormatter: () => ({ dateTime: () => "4 Jul 2026" }),
  useLocale: () => "en-US",
}))
// Stub the client delete leaf — its own behavior is covered in delete-file-button.test.tsx.
vi.mock("./delete-file-button", () => ({
  DeleteFileButton: ({ fileId }: { fileId: string }) => (
    <button data-testid="delete" data-file-id={fileId} />
  ),
}))

import { UploadedFileList } from "./uploaded-file-list"
import type { UploadedFileView } from "../uploaded-file-view"

afterEach(cleanup)

const noopDelete = async () => ({ ok: true }) as const
const PROJECT = "clh1234567890abcdefghijkl"

const files: UploadedFileView[] = [
  {
    id: "id_1",
    name: "bracket.dxf",
    sizeBytes: 2048,
    status: "UPLOADED",
    parseError: null,
    createdAt: "2026-07-04T00:00:00.000Z",
  },
  {
    id: "id_2",
    name: "plate.dxf",
    sizeBytes: 1024 * 1024,
    status: "FAILED",
    parseError: "UNREADABLE",
    createdAt: "2026-07-04T00:00:00.000Z",
  },
]

describe("UploadedFileList", () => {
  it("renders the empty state when there are no files", () => {
    render(<UploadedFileList files={[]} projectId={PROJECT} deleteAction={noopDelete} />)

    expect(screen.getByText("list.empty.title")).toBeTruthy()
    expect(screen.getByText("list.empty.description")).toBeTruthy()
    expect(screen.queryByRole("table")).toBeNull()
  })

  it("renders a row per file with name, formatted size, status, and a delete button", () => {
    const { container } = render(
      <UploadedFileList files={files} projectId={PROJECT} deleteAction={noopDelete} />,
    )

    // One header row + one row per file.
    expect(container.querySelectorAll("tbody tr")).toHaveLength(2)
    expect(screen.getByText("bracket.dxf")).toBeTruthy()
    expect(screen.getByText("plate.dxf")).toBeTruthy()
    expect(screen.getByText("2 KB")).toBeTruthy()
    expect(screen.getByText("1 MB")).toBeTruthy()
    expect(screen.getAllByTestId("delete")).toHaveLength(2)
  })

  it("never renders internal fields (storageKey / parseError)", () => {
    const { container } = render(
      <UploadedFileList files={files} projectId={PROJECT} deleteAction={noopDelete} />,
    )

    expect(container.textContent).not.toContain("storageKey")
    expect(container.textContent).not.toContain("parseError")
    expect(container.textContent).not.toContain("projects/") // no object-key path leaks
  })
})
