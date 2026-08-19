import type { NestingJobStatus } from "@/server/db"

import type { NestingJobView } from "./services/nesting.service"

/**
 * The project-detail summary projection (FT-060 · R5) — `NestingJobView` reduced to exactly what the
 * latest-job summary renders. **Deliberately drops `snapshot`** (which carries the part geometry) and
 * `createdByUserId`: a display island runs on the client, so shipping the geometry would bloat the
 * payload and leak it needlessly (the "select only required fields" rule + the `toUploadedFileView`
 * precedent). The full geometry stays server-side on the job; FT-070 reads it for the SVG layout.
 */
export interface NestingJobSummaryView {
  readonly id: string
  readonly status: NestingJobStatus // MVP writes DONE | FAILED
  readonly utilization: number | null // 0–1 (DONE)
  readonly wastePercent: number | null
  readonly sheetsRequired: number | null
  readonly estimatedWeight: number | null // kg
  readonly error: string | null // a NestingError code token (FAILED only)
  readonly createdAt: Date
}

// Cost is intentionally absent — it is derived from these physical numbers + the project's current
// pricing at render time (the page computes it and passes it to the summary component separately).
export const toJobSummary = (job: NestingJobView): NestingJobSummaryView => ({
  id: job.id,
  status: job.status,
  utilization: job.utilization,
  wastePercent: job.wastePercent,
  sheetsRequired: job.sheetsRequired,
  estimatedWeight: job.estimatedWeight,
  error: job.error,
  createdAt: job.createdAt,
})
