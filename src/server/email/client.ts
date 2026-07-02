import "server-only"

import { Resend } from "resend"

import { env } from "@/config/env"

/**
 * Resend SDK singleton (FT-010 · R4) — `server-only`, holds the API key.
 *
 * Nothing outside `src/server/email` may import this: all sending goes through
 * `EmailService` so the provider stays swappable (ADR-010).
 */
export const resend = new Resend(env.RESEND_API_KEY)
