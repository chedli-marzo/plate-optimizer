-- CreateEnum
CREATE TYPE "RotationMode" AS ENUM ('NONE', 'STEP_90', 'FREE');

-- CreateTable
CREATE TABLE "NestingParameters" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "sheetWidth" DOUBLE PRECISION NOT NULL,
    "sheetHeight" DOUBLE PRECISION NOT NULL,
    "sheetThickness" DOUBLE PRECISION NOT NULL,
    "material" TEXT,
    "pricePerSheet" DOUBLE PRECISION,
    "materialDensity" DOUBLE PRECISION NOT NULL,
    "kerf" DOUBLE PRECISION NOT NULL,
    "minSpacing" DOUBLE PRECISION NOT NULL,
    "edgeMargin" DOUBLE PRECISION NOT NULL,
    "rotationMode" "RotationMode" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NestingParameters_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NestingParameters_projectId_key" ON "NestingParameters"("projectId");

-- AddForeignKey
ALTER TABLE "NestingParameters" ADD CONSTRAINT "NestingParameters_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

