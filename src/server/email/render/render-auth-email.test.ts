import { describe, expect, it } from "vitest"

import { renderEmailChangeNotification } from "./email-change"
import { renderPasswordResetEmail } from "./reset-password"
import { renderVerificationEmail } from "./verification"

const URL = "https://app.example.com/verify?token=opaque"

describe("email render layer", () => {
  it("renders the English verification email (subject + CTA + url)", async () => {
    const { subject, html } = await renderVerificationEmail("en", URL)

    expect(subject).toBe("Verify your email address")
    expect(html).toContain("Verify email")
    expect(html).toContain(URL)
    expect(html.length).toBeGreaterThan(0)
  })

  it("localizes to French (subject + CTA)", async () => {
    const { subject, html } = await renderVerificationEmail("fr", URL)

    expect(subject).toBe("Vérifiez votre adresse e-mail")
    // `render` HTML-escapes the apostrophe in "l'e-mail", so match the stable token.
    expect(html).toContain("Vérifier")
  })

  it("renders the password-reset email with its own copy", async () => {
    const { subject, html } = await renderPasswordResetEmail("en", URL)

    expect(subject).toBe("Reset your password")
    expect(html).toContain("Reset password")
    expect(html).toContain(URL)
  })

  it("renders the email-change notification with its own copy", async () => {
    const { subject, html } = await renderEmailChangeNotification("en", URL)

    expect(subject).toBe("Your email is being changed")
    expect(html).toContain("Review your account")
    expect(html).toContain(URL)
  })
})
