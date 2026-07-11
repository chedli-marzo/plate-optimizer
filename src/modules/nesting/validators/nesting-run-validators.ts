import { z } from "zod"

/**
 * Transport request validation (FT-060 · R3) — well-formedness of the ids the route + action receive,
 * before any service/DB round-trip. Every id is a cuid (`@default(cuid())`, R1). Messages are
 * `nesting`-namespace i18n keys (`validation.*`); `.strip()` drops any extra client field (a `userId`,
 * geometry, parameters) so it is never forwarded — the client supplies **only** the project/job id;
 * parts + parameters are read server-side. Mirrors the parts transport validators.
 */
const cuid = z.cuid({ message: "validation.idInvalid" })

/** `POST /api/nesting` body — run a nesting job for one project (the service reads its parts/params). */
export const runNestingSchema = z.object({ projectId: cuid }).strip()

/** `GET /api/nesting/[id]` path param — poll one job. */
export const jobIdSchema = z.object({ id: cuid }).strip()

export type RunNestingRequest = z.infer<typeof runNestingSchema>
export type JobIdParam = z.infer<typeof jobIdSchema>
