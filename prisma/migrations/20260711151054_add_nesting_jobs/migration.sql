-- CreateEnum
CREATE TYPE "NestingMode" AS ENUM ('FAST');

-- CreateEnum
CREATE TYPE "NestingJobStatus" AS ENUM ('PENDING', 'RUNNING', 'DONE', 'FAILED');

-- CreateTable
CREATE TABLE "NestingJob" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "createdByUserId" TEXT,
    "mode" "NestingMode" NOT NULL,
    "status" "NestingJobStatus" NOT NULL,
    "snapshot" JSONB NOT NULL,
    "utilization" DOUBLE PRECISION,
    "wastePercent" DOUBLE PRECISION,
    "sheetsRequired" INTEGER,
    "estimatedWeight" DOUBLE PRECISION,
    "estimatedCost" DOUBLE PRECISION,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NestingJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Sheet" (
    "id" TEXT NOT NULL,
    "nestingJobId" TEXT NOT NULL,
    "index" INTEGER NOT NULL,
    "placements" JSONB NOT NULL,
    "utilization" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "Sheet_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "NestingJob_projectId_createdAt_idx" ON "NestingJob"("projectId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Sheet_nestingJobId_index_idx" ON "Sheet"("nestingJobId", "index");

-- AddForeignKey
ALTER TABLE "NestingJob" ADD CONSTRAINT "NestingJob_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NestingJob" ADD CONSTRAINT "NestingJob_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Sheet" ADD CONSTRAINT "Sheet_nestingJobId_fkey" FOREIGN KEY ("nestingJobId") REFERENCES "NestingJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

