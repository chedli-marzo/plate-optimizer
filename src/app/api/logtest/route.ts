import { NextResponse } from "next/server"
import { logger } from "@/server/observability/logger"
import { withRequestContext } from "@/server/observability/with-request-context"

export const runtime = "nodejs"
export const GET = withRequestContext(async () => {
  logger.info("with fields", { projectId: "p_123", parts: 128 })
  logger.info("redaction demo", { user: "alice", password: "hunter2", nested: { token: "x" } })
  logger.child({ module: "nesting", jobId: "j_9" }).warn("slow", { ms: 4200 })
  try {
    throw new Error("boom")
  } catch (e) {
    logger.error("failed", e)
  }
  return NextResponse.json({ ok: true })
})
