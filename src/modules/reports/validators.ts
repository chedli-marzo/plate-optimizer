import { z } from "zod"

/**
 * Report route param validation (FT-080 · R2) — the `jobId` is well-formed before any service/DB call.
 * A `NestingJob` id is a `@default(cuid())`, so `z.cuid()`. `.strip()` drops any extra client field.
 * Message is a `reports`-namespace i18n key.
 */
const cuid = z.cuid({ message: "validation.idInvalid" })

export const reportParamsSchema = z.object({ jobId: cuid }).strip()
export type ReportParams = z.infer<typeof reportParamsSchema>
