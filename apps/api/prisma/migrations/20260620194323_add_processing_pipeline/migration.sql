-- CreateEnum
CREATE TYPE "ProcessingStatus" AS ENUM ('QUEUED', 'CONVERTING', 'COMPRESSING', 'GENERATING_VARIANTS', 'COMPLETE', 'FAILED');

-- CreateEnum
CREATE TYPE "VariantType" AS ENUM ('THUMBNAIL', 'WEB', 'FULL');

-- AlterTable
ALTER TABLE "Image" ADD COLUMN     "compressionRatio" DOUBLE PRECISION,
ADD COLUMN     "processingError" TEXT,
ADD COLUMN     "processingStatus" "ProcessingStatus",
ADD COLUMN     "s3KeyCompressed" TEXT,
ADD COLUMN     "s3KeyMaster" TEXT;

-- CreateTable
CREATE TABLE "ImageVariant" (
    "id" TEXT NOT NULL,
    "imageId" TEXT NOT NULL,
    "variantType" "VariantType" NOT NULL,
    "s3Key" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "compressionRatio" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImageVariant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ImageVariant_imageId_idx" ON "ImageVariant"("imageId");

-- CreateIndex
CREATE UNIQUE INDEX "ImageVariant_imageId_variantType_key" ON "ImageVariant"("imageId", "variantType");

-- CreateIndex
CREATE INDEX "Image_processingStatus_idx" ON "Image"("processingStatus");

-- AddForeignKey
ALTER TABLE "ImageVariant" ADD CONSTRAINT "ImageVariant_imageId_fkey" FOREIGN KEY ("imageId") REFERENCES "Image"("id") ON DELETE CASCADE ON UPDATE CASCADE;
