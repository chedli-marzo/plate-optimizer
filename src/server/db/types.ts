import type { Prisma, PrismaClient } from "@/generated/prisma/client"

/**
 * A database handle usable by any repository / data-access function.
 *
 * Either the long-lived Prisma singleton or a transaction-scoped client. Because
 * both satisfy `Db`, the same data-access function runs unchanged inside or outside
 * a `prisma.$transaction(...)` — no duplicated "transactional" variants.
 */
export type Db = PrismaClient | Prisma.TransactionClient
