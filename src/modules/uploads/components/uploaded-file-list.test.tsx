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

import { UploadedFileList } from "./uploaded-file-list"
import type { UploadedFileView } from "../uploaded-file-view"

afterEach(cleanup)

const files: UploadedFileView[] = [
  {
    id: "id_1",
    name: "bracket.dxf",
    sizeBytes: 2048,
    status: "UPLOADED",
    createdAt: "2026-07-04T00:00:00.000Z",
  },
  {
    id: "id_2",
    name: "plate.dxf",
    sizeBytes: 1024 * 1024,
    status: "FAILED",
    createdAt: "2026-07-04T00:00:00.000Z",
  },
]

describe("UploadedFileList", () => {
  it("renders the empty state when there are no files", () => {
    render(<UploadedFileList files={[]} />)

    expect(screen.getByText("list.empty.title")).toBeTruthy()
    expect(screen.getByText("list.empty.description")).toBeTruthy()
    expect(screen.queryByRole("table")).toBeNull()
  })

  it("renders a row per file with name, formatted size, and status", () => {
    const { container } = render(<UploadedFileList files={files} />)

    // One header row + one row per file.
    expect(container.querySelectorAll("tbody tr")).toHaveLength(2)
    expect(screen.getByText("bracket.dxf")).toBeTruthy()
    expect(screen.getByText("plate.dxf")).toBeTruthy()
    expect(screen.getByText("2 KB")).toBeTruthy()
    expect(screen.getByText("1 MB")).toBeTruthy()
  })

  it("never renders internal fields (storageKey / parseError)", () => {
    const { container } = render(<UploadedFileList files={files} />)

    expect(container.textContent).not.toContain("storageKey")
    expect(container.textContent).not.toContain("parseError")
    expect(container.textContent).not.toContain("projects/") // no object-key path leaks
  })
})
