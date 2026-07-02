/**
 * Canonical email normalization (FT-010 · R5, Security Model).
 *
 * `trim → toLowerCase → NFKC` so `John@x.com`, ` JOHN@x.com`, and `john@x.com` collapse
 * to one identity. The **single** source of this transform: the client Zod schema and the
 * server-side Better Auth `user.create.before` hook both call it, so form and storage can
 * never disagree on what counts as "the same email".
 */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase().normalize("NFKC")
}
