-- CreateTable
CREATE TABLE "SheetStock" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "width" DOUBLE PRECISION NOT NULL,
    "height" DOUBLE PRECISION NOT NULL,
    "thickness" DOUBLE PRECISION NOT NULL,
    "material" TEXT NOT NULL,
    "pricePerSheet" DOUBLE PRECISION,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SheetStock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SheetStock_userId_isActive_idx" ON "SheetStock"("userId", "isActive");

-- AddForeignKey
ALTER TABLE "SheetStock" ADD CONSTRAINT "SheetStock_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
