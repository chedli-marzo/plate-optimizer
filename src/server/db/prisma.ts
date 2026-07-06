import "server-only"

import { PrismaPg } from "@prisma/adapter-pg"

import { env } from "@/config/env"
import { PrismaClient } from "@/generated/prisma/client"

/**
 * Single Prisma client per process.
 *
 * Prisma 7 connects through a driver adapter (no Rust engine). The connection
 * string comes from the validated `env` (R3), not raw `process.env`. The client is
 * cached on `globalThis` outside production so HMR doesn't open a new pool on every
 * reload and exhaust Neon connections.
 *
 * `server/db/prisma.ts` is the only place the client is constructed. Feature code
 * accesses the database through repositories/services (architecture §10), never by
 * importing this client into UI or route handlers. `server-only` makes an accidental
 * client-bundle import a build error.
 */
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient
}

const createPrismaClient = (): PrismaClient => {
  const adapter = new PrismaPg({ connectionString: env.DATABASE_URL })
  return new PrismaClient({ adapter, log: ["error", "warn"] })
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient()

if (env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma
}
