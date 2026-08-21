// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"

import messages from "../../../../messages/en.json"
import { NestControl, type NestRunResult } from "./nest-control"

const refresh = vi.fn()
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }))

afterEach(cleanup)

const PROJECT_ID = "proj1234567890abcdefghijkl"

const renderControl = (
  action: (input: { projectId: string; mode: "FAST" | "ACCURATE" }) => Promise<NestRunResult>,
  disabled = false,
) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <NestControl projectId={PROJECT_ID} action={action} disabled={disabled} />
    </NextIntlClientProvider>,
  )

describe("NestControl", () => {
  it("renders a disabled hint (no button) when not nesting-ready", () => {
    const action = vi.fn()
    renderControl(action, true)
    expect(screen.getByText("Confirm at least one part before you can nest.")).toBeTruthy()
    expect(screen.queryByRole("button")).toBeNull()
    expect(action).not.toHaveBeenCalled()
  })

  it("runs the action with the default FAST mode and refreshes on success", async () => {
    const action = vi.fn(async () => ({ ok: true }) as NestRunResult)
    const user = userEvent.setup()
    renderControl(action)

    await user.click(screen.getByRole("button", { name: "Nest parts" }))

    await waitFor(() =>
      expect(action).toHaveBeenCalledWith({ projectId: PROJECT_ID, mode: "FAST" }),
    )
    await waitFor(() => expect(refresh).toHaveBeenCalled())
  })

  it("runs the action with ACCURATE after selecting the Accurate mode (FT-170)", async () => {
    const action = vi.fn(async () => ({ ok: true }) as NestRunResult)
    const user = userEvent.setup()
    renderControl(action)

    await user.click(screen.getByRole("radio", { name: "Accurate" }))
    await user.click(screen.getByRole("button", { name: "Nest parts" }))

    await waitFor(() =>
      expect(action).toHaveBeenCalledWith({ projectId: PROJECT_ID, mode: "ACCURATE" }),
    )
  })

  it("renders the localized error on a !ok result (and still refreshes)", async () => {
    const action = vi.fn(
      async () => ({ ok: false, error: { key: "errors.notReady" } }) as NestRunResult,
    )
    const user = userEvent.setup()
    renderControl(action)

    await user.click(screen.getByRole("button", { name: "Nest parts" }))

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe(
        "Confirm at least one part before nesting.",
      ),
    )
    expect(refresh).toHaveBeenCalled()
  })

  it("interpolates the enumerated stock groups into the mixed-material error (FT-130)", async () => {
    const action = vi.fn(
      async () =>
        ({
          ok: false,
          error: {
            key: "errors.mixedMaterialThickness",
            params: { groups: "Aluminium 3 mm, Steel 6 mm" },
          },
        }) as NestRunResult,
    )
    const user = userEvent.setup()
    renderControl(action)

    await user.click(screen.getByRole("button", { name: "Nest parts" }))

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("Aluminium 3 mm, Steel 6 mm"),
    )
  })
})
