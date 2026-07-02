import { z } from "zod"

import { normalizeEmail } from "./normalize-email"

/**
 * Shared authentication validation rules (FT-010 · R5, Security Model).
 *
 * Defined once, consumed by every auth entry point — the client forms (via
 * `zodResolver`) and, where applicable, the server. Grouped under `authValidators` so it
 * scales as change-password / forgot-password / profile land. Error messages are i18n
 * **keys** (`auth.validation.*`); the form resolves them through next-intl.
 */

// Password policy: 12–128 chars, no forced composition, NEVER trimmed (NIST 800-63B).
const password = z
  .string()
  .min(12, { message: "auth.validation.passwordMin" })
  .max(128, { message: "auth.validation.passwordMax" })

// Email: normalize first (so leading/trailing space doesn't fail format), then validate.
const email = z
  .string()
  .transform(normalizeEmail)
  .pipe(z.email({ message: "auth.validation.emailInvalid" }))

// Name: required, trimmed, 1–100 chars after trim.
const name = z
  .string()
  .trim()
  .min(1, { message: "auth.validation.nameRequired" })
  .max(100, { message: "auth.validation.nameMax" })

const registerSchema = z.object({ email, password, name })

const loginSchema = z.object({
  email,
  // Login only checks presence — the policy is enforced at registration.
  password: z.string().min(1, { message: "auth.validation.passwordRequired" }),
})

export const authValidators = {
  register: registerSchema,
  login: loginSchema,
  password,
} as const

export type RegisterInput = z.infer<typeof registerSchema>
export type LoginInput = z.infer<typeof loginSchema>
