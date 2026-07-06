import { z } from "zod"

import { normalizeEmail } from "./normalize-email"

/**
 * Shared authentication validation rules (FT-010 · R5, Security Model).
 *
 * Defined once, consumed by every auth entry point — the client forms (via
 * `zodResolver`) and, where applicable, the server. Grouped under `authValidators` so it
 * scales as change-password / forgot-password / profile land. Error messages are i18n
 * **keys** relative to the `auth` namespace (`validation.*`); the form resolves them
 * through `useTranslations("auth")`.
 */

// Password policy: 12–128 chars, no forced composition, NEVER trimmed (NIST 800-63B).
const password = z
  .string()
  .min(12, { message: "validation.passwordMin" })
  .max(128, { message: "validation.passwordMax" })

// Email: normalize first (so leading/trailing space doesn't fail format), then validate.
const email = z
  .string()
  .transform(normalizeEmail)
  .pipe(z.email({ message: "validation.emailInvalid" }))

// Name: required, trimmed, 1–100 chars after trim.
const name = z
  .string()
  .trim()
  .min(1, { message: "validation.nameRequired" })
  .max(100, { message: "validation.nameMax" })

const registerSchema = z.object({ email, password, name })

const loginSchema = z.object({
  email,
  // Login only checks presence — the policy is enforced at registration.
  password: z.string().min(1, { message: "validation.passwordRequired" }),
})

// Profile display-name update (R9) — same rule as registration's `name`, stated via the shared
// `name` schema so the frontend form and the server action can never diverge.
const profileNameSchema = z.object({ name })

// Change email (R9): a valid, normalized new address that differs from the current one. A factory
// binds the current email so both the form and the server action share the "must differ" rule
// (Better Auth also rejects an unchanged address server-side — defense in depth).
const changeEmailSchema = z.object({ newEmail: email })
const changeEmailFor = (currentEmail: string) =>
  changeEmailSchema.refine((data) => data.newEmail !== normalizeEmail(currentEmail), {
    message: "validation.emailUnchanged",
    path: ["newEmail"],
  })

const forgotPasswordSchema = z.object({ email })

const resendVerificationSchema = z.object({ email })

const resetPasswordSchema = z
  .object({ password, confirmPassword: z.string() })
  .refine((data) => data.password === data.confirmPassword, {
    message: "validation.passwordMismatch",
    path: ["confirmPassword"],
  })

// Change password (R9): current must be present; new follows the full policy; confirm must match
// and differ from current. `confirmPassword` is a UI-only guard — the action never forwards it.
const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, { message: "validation.passwordRequired" }),
    newPassword: password,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "validation.passwordMismatch",
    path: ["confirmPassword"],
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    message: "validation.passwordUnchanged",
    path: ["newPassword"],
  })

export const authValidators = {
  register: registerSchema,
  login: loginSchema,
  password,
  forgotPassword: forgotPasswordSchema,
  resetPassword: resetPasswordSchema,
  resendVerification: resendVerificationSchema,
  profileName: profileNameSchema,
  changePassword: changePasswordSchema,
  changeEmail: changeEmailFor,
} as const

export type RegisterInput = z.infer<typeof registerSchema>
export type LoginInput = z.infer<typeof loginSchema>
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>
export type ResendVerificationInput = z.infer<typeof resendVerificationSchema>
export type ProfileNameInput = z.infer<typeof profileNameSchema>
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>
export type ChangeEmailInput = z.infer<typeof changeEmailSchema>
