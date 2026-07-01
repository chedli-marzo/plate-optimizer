import { Prisma } from "@/generated/prisma/client"

/**
 * Normalized database error (FT-000 · R6 / data-access layer).
 *
 * Repositories never throw across their boundary — they map Prisma failures to this
 * closed set via `fromPrismaError`, so callers can pattern-match instead of
 * inspecting Prisma internals. `message` is a safe, generic string (never the raw
 * Prisma message, which can contain query/connection detail); the original error is
 * kept on `cause` for server-side logging only and must never be sent to a client.
 */
export type DbErrorCode = "NOT_FOUND" | "CONFLICT" | "CONNECTION" | "UNKNOWN"

export interface DbError {
  readonly code: DbErrorCode
  readonly message: string
  readonly cause?: unknown
}

const MESSAGES: Record<DbErrorCode, string> = {
  NOT_FOUND: "The requested record was not found.",
  CONFLICT: "The operation conflicts with an existing record.",
  CONNECTION: "The database is unreachable.",
  UNKNOWN: "An unexpected database error occurred.",
}

export const dbError = (code: DbErrorCode, cause?: unknown): DbError => ({
  code,
  message: MESSAGES[code],
  cause,
})

/** Prisma known-request error codes we care about (docs: prisma error reference). */
const CONNECTION_CODES = new Set(["P1000", "P1001", "P1002", "P1008", "P1017"])

export const fromPrismaError = (error: unknown): DbError => {
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return dbError("CONNECTION", error)
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2025") return dbError("NOT_FOUND", error)
    if (error.code === "P2002") return dbError("CONFLICT", error)
    if (CONNECTION_CODES.has(error.code)) return dbError("CONNECTION", error)
    return dbError("UNKNOWN", error)
  }
  return dbError("UNKNOWN", error)
}
