import "server-only"

import { env } from "@/config/env"
import type { EmailProvider } from "./types"

let activeProvider: EmailProvider | null = null

export async function getEmailClient(): Promise<EmailProvider> {
  if (activeProvider) return activeProvider

  const from = env.EMAIL_FROM
  const fromName = env.EMAIL_FROM_NAME

  const { createBrevoProvider } = await import("./providers/brevo")
  activeProvider = createBrevoProvider(env.BREVO_API_KEY, from, fromName)

  return activeProvider
}
