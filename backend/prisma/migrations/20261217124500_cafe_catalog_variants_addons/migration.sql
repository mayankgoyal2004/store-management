-- Separate cafe vs grocery catalog; menu variants/addons

CREATE TYPE "ProductCatalogKind" AS ENUM ('GROCERY', 'CAFE');

ALTER TABLE "Product"
  ADD COLUMN "catalogKind" "ProductCatalogKind" NOT NULL DEFAULT 'GROCERY';

CREATE INDEX "Product_organizationId_catalogKind_isActive_idx"
  ON "Product"("organizationId", "catalogKind", "isActive");

CREATE TABLE "CafeMenuItemVariant" (
  "id" SERIAL NOT NULL,
  "organizationId" INTEGER NOT NULL,
  "storeId" INTEGER NOT NULL,
  "menuItemId" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "priceDelta" DECIMAL(12, 2) NOT NULL DEFAULT 0,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CafeMenuItemVariant_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CafeMenuItemAddon" (
  "id" SERIAL NOT NULL,
  "organizationId" INTEGER NOT NULL,
  "storeId" INTEGER NOT NULL,
  "menuItemId" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "priceDelta" DECIMAL(12, 2) NOT NULL DEFAULT 0,
  "maxQuantity" INTEGER NOT NULL DEFAULT 1,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CafeMenuItemAddon_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CafeMenuItemVariant_menuItemId_name_key" ON "CafeMenuItemVariant"("menuItemId", "name");
CREATE INDEX "CafeMenuItemVariant_menuItemId_isActive_sortOrder_idx" ON "CafeMenuItemVariant"("menuItemId", "isActive", "sortOrder");

CREATE UNIQUE INDEX "CafeMenuItemAddon_menuItemId_name_key" ON "CafeMenuItemAddon"("menuItemId", "name");
CREATE INDEX "CafeMenuItemAddon_menuItemId_isActive_sortOrder_idx" ON "CafeMenuItemAddon"("menuItemId", "isActive", "sortOrder");

ALTER TABLE "CafeMenuItemVariant"
  ADD CONSTRAINT "CafeMenuItemVariant_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CafeMenuItemVariant"
  ADD CONSTRAINT "CafeMenuItemVariant_organizationId_storeId_menuItemId_fkey"
  FOREIGN KEY ("organizationId", "storeId", "menuItemId") REFERENCES "CafeMenuItem"("organizationId", "storeId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CafeMenuItemAddon"
  ADD CONSTRAINT "CafeMenuItemAddon_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CafeMenuItemAddon"
  ADD CONSTRAINT "CafeMenuItemAddon_organizationId_storeId_menuItemId_fkey"
  FOREIGN KEY ("organizationId", "storeId", "menuItemId") REFERENCES "CafeMenuItem"("organizationId", "storeId", "id") ON DELETE CASCADE ON UPDATE CASCADE;
