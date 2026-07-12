// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"

import messages from "../../../../messages/en.json"
import { DEFAULT_NESTING_PARAMETERS } from "../constants/default-nesting-parameters"
import {
  NestingParametersForm,
  type NestingParametersActionResult,
} from "./nesting-parameters-form"

afterEach(cleanup)

const PROJECT_ID = "proj1234567890abcdefghijkl"

type Action = (
  input: { projectId: string } & Record<string, unknown>,
) => Promise<NestingParametersActionResult>

const renderForm = (action: Action) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <NestingParametersForm
        projectId={PROJECT_ID}
        defaultValues={DEFAULT_NESTING_PARAMETERS}
        action={action as never}
      />
    </NextIntlClientProvider>,
  )

describe("NestingParametersForm", () => {
  it("prefills from defaultValues and renders the save button", () => {
    renderForm(vi.fn())
    expect((screen.getByLabelText("Width (mm)") as HTMLInputElement).value).toBe("3000")
    expect((screen.getByLabelText("Density (kg/m³)") as HTMLInputElement).value).toBe("7850")
    expect(screen.getByRole("button", { name: "Save parameters" })).toBeTruthy()
  })

  it("submits { projectId, ...values } (blanks coerced to null) and shows success", async () => {
    const action = vi.fn(
      async () =>
        ({ ok: true, parameters: DEFAULT_NESTING_PARAMETERS }) as NestingParametersActionResult,
    )
    const user = userEvent.setup()
    renderForm(action)

    await user.click(screen.getByRole("button", { name: "Save parameters" }))

    await waitFor(() =>
      expect(action).toHaveBeenCalledWith(
        expect.objectContaining({
          projectId: PROJECT_ID,
          sheetWidth: 3000,
          materialDensity: 7850,
          rotationMode: "STEP_90",
          material: null,
          pricePerSheet: null,
        }),
      ),
    )
    const status = await screen.findByRole("status")
    expect(status.textContent).toBe("Parameters saved.")
  })

  it("shows a non-enumerating alert when the action fails", async () => {
    const action = vi.fn(
      async () => ({ ok: false, error: "errors.notFound" }) as NestingParametersActionResult,
    )
    const user = userEvent.setup()
    renderForm(action)

    await user.click(screen.getByRole("button", { name: "Save parameters" }))

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe("Project not found.")
  })

  it("blocks submit and never calls the action for an invalid value", async () => {
    const action = vi.fn()
    const user = userEvent.setup()
    renderForm(action as never)

    const width = screen.getByLabelText("Width (mm)")
    await user.clear(width)
    await user.type(width, "0")
    await user.click(screen.getByRole("button", { name: "Save parameters" }))

    await waitFor(() =>
      expect(screen.getByText("Sheet width must be greater than 0.")).toBeTruthy(),
    )
    expect(action).not.toHaveBeenCalled()
  })
})
