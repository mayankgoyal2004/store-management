-- CreateEnum
CREATE TYPE "OfferType" AS ENUM ('PERCENTAGE', 'FIXED', 'BOGO');

-- CreateEnum
CREATE TYPE "OfferScope" AS ENUM ('ALL', 'CATEGORY', 'PRODUCT');

-- AlterEnum
ALTER TYPE "Resource" ADD VALUE 'OFFER';

-- CreateTable
CREATE TABLE "Offer" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "OfferType" NOT NULL,
    "value" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "scope" "OfferScope" NOT NULL DEFAULT 'ALL',
    "categoryId" INTEGER,
    "productId" INTEGER,
    "storeId" INTEGER,
    "minOrderAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "startDate" DATE NOT NULL,
    "endDate" DATE NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Offer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Offer_organizationId_isActive_startDate_endDate_idx" ON "Offer"("organizationId", "isActive", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "Offer_organizationId_storeId_idx" ON "Offer"("organizationId", "storeId");

-- CreateIndex
CREATE UNIQUE INDEX "Offer_organizationId_id_key" ON "Offer"("organizationId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Offer_organizationId_code_key" ON "Offer"("organizationId", "code");

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_organizationId_storeId_fkey" FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_organizationId_categoryId_fkey" FOREIGN KEY ("organizationId", "categoryId") REFERENCES "Category"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_organizationId_productId_fkey" FOREIGN KEY ("organizationId", "productId") REFERENCES "Product"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
