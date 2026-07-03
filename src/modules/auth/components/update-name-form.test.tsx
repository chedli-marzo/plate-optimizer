// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { NextIntlClientProvider } from "next-intl"

import messages from "../../../../messages/en.json"
import { UpdateNameForm, type UpdateNameActionResult } from "./update-name-form"

afterEach(cleanup)

const renderForm = (action: (input: { name: string }) => Promise<UpdateNameActionResult>) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <UpdateNameForm currentName="Ada" action={action} />
    </NextIntlClientProvider>,
  )

const changeName = async (user: ReturnType<typeof userEvent.setup>, value: string) => {
  const input = screen.getByLabelText("Name")
  await user.clear(input)
  await user.type(input, value)
}

describe("UpdateNameForm", () => {
  it("prefills the current name and shows the save button", () => {
    renderForm(vi.fn())
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Ada")
    expect(screen.getByRole("button", { name: "Save name" })).toBeTruthy()
  })

  it("submits the new name and shows a success status", async () => {
    const action = vi.fn(async () => ({ ok: true, name: "Grace" }) as UpdateNameActionResult)
    const user = userEvent.setup()
    renderForm(action)

    await changeName(user, "Grace")
    await user.click(screen.getByRole("button", { name: "Save name" }))

    await waitFor(() => expect(action).toHaveBeenCalledWith({ name: "Grace" }))
    const status = await screen.findByRole("status")
    expect(status.textContent).toBe("Name updated.")
  })

  it("shows a non-enumerating alert when the action fails", async () => {
    const action = vi.fn(
      async () => ({ ok: false, error: "errors.generic" }) as UpdateNameActionResult,
    )
    const user = userEvent.setup()
    renderForm(action)

    await changeName(user, "Grace")
    await user.click(screen.getByRole("button", { name: "Save name" }))

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe("Something went wrong. Please try again.")
  })

  it("blocks submit and never calls the action when the name is empty", async () => {
    const action = vi.fn()
    const user = userEvent.setup()
    renderForm(action)

    await user.clear(screen.getByLabelText("Name"))
    await user.click(screen.getByRole("button", { name: "Save name" }))

    await waitFor(() => expect(screen.getByText("Enter your name.")).toBeTruthy())
    expect(action).not.toHaveBeenCalled()
  })
})
