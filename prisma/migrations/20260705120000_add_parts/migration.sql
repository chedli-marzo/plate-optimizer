-- CreateEnum
CREATE TYPE "DetectedEntityType" AS ENUM ('LWPOLYLINE', 'POLYLINE', 'CIRCLE');

-- CreateTable
CREATE TABLE "DetectedPart" (
    "id" TEXT NOT NULL,
    "uploadedFileId" TEXT NOT NULL,
    "polygon" JSONB NOT NULL,
    "boundingBox" JSONB NOT NULL,
    "sourceEntityType" "DetectedEntityType" NOT NULL,
    "sourceEntityHandle" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DetectedPart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConfirmedPart" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "originDetectedHandle" TEXT,
    "polygon" JSONB NOT NULL,
    "boundingBox" JSONB NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "thickness" DOUBLE PRECISION NOT NULL,
    "material" TEXT NOT NULL,
    "rotation" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConfirmedPart_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DetectedPart_uploadedFileId_sourceEntityHandle_idx" ON "DetectedPart"("uploadedFileId", "sourceEntityHandle");

-- CreateIndex
CREATE INDEX "ConfirmedPart_projectId_createdAt_idx" ON "ConfirmedPart"("projectId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "DetectedPart" ADD CONSTRAINT "DetectedPart_uploadedFileId_fkey" FOREIGN KEY ("uploadedFileId") REFERENCES "UploadedFile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConfirmedPart" ADD CONSTRAINT "ConfirmedPart_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
