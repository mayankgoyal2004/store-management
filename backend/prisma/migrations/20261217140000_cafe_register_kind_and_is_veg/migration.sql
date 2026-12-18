-- CreateEnum
CREATE TYPE "RegisterKind" AS ENUM ('GROCERY', 'CAFE');

-- AlterTable
ALTER TABLE "Product" ADD COLUMN "isVeg" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Register" ADD COLUMN "registerKind" "RegisterKind" NOT NULL DEFAULT 'GROCERY';

-- CreateIndex
CREATE INDEX "Register_storeId_registerKind_isActive_idx" ON "Register"("storeId", "registerKind", "isActive");
