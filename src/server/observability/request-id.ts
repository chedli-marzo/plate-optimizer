/**
 * The request-correlation header name (FT-000 · R8, ADR-013).
 *
 * Shared by the Edge middleware (which assigns it) and the Node request-context
 * wrapper (which reads it). Deliberately dependency-free and NOT `server-only` so the
 * Edge middleware can import it.
 */
export const REQUEST_ID_HEADER = "x-request-id"
