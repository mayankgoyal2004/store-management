-- Counter cafe (hybrid store modules) + channel-ready menu pricing

CREATE TYPE "SalesChannel" AS ENUM ('COUNTER', 'SWIGGY', 'ZOMATO');
CREATE TYPE "CafeServiceMode" AS ENUM ('DINE_IN', 'TAKEAWAY', 'DELIVERY');

ALTER TYPE "Resource" ADD VALUE 'CAFE_MENU';

ALTER TABLE "Store"
  ADD COLUMN "groceryEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "cafeEnabled" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Sale"
  ADD COLUMN "salesChannel" "SalesChannel" NOT NULL DEFAULT 'COUNTER',
  ADD COLUMN "serviceMode" "CafeServiceMode",
  ADD COLUMN "packagingTotal" DECIMAL(12, 2) NOT NULL DEFAULT 0,
  ADD COLUMN "externalOrderId" TEXT,
  ADD COLUMN "externalChannelRef" TEXT;

CREATE INDEX "Sale_storeId_salesChannel_occurredAt_idx" ON "Sale"("storeId", "salesChannel", "occurredAt");
CREATE INDEX "Sale_storeId_externalOrderId_idx" ON "Sale"("storeId", "externalOrderId");

ALTER TABLE "SaleItem"
  ADD COLUMN "menuItemId" INTEGER,
  ADD COLUMN "packagingCharge" DECIMAL(12, 2) NOT NULL DEFAULT 0;

CREATE INDEX "SaleItem_menuItemId_idx" ON "SaleItem"("menuItemId");

CREATE TABLE "CafeMenuCategory" (
  "id" SERIAL NOT NULL,
  "organizationId" INTEGER NOT NULL,
  "storeId" INTEGER NOT NULL,
  "name" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CafeMenuCategory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CafeMenuItem" (
  "id" SERIAL NOT NULL,
  "organizationId" INTEGER NOT NULL,
  "storeId" INTEGER NOT NULL,
  "menuCategoryId" INTEGER NOT NULL,
  "productId" INTEGER NOT NULL,
  "displayName" TEXT NOT NULL,
  "description" TEXT,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isAvailable" BOOLEAN NOT NULL DEFAULT true,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CafeMenuItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CafeMenuItemPrice" (
  "id" SERIAL NOT NULL,
  "organizationId" INTEGER NOT NULL,
  "storeId" INTEGER NOT NULL,
  "menuItemId" INTEGER NOT NULL,
  "channel" "SalesChannel" NOT NULL,
  "serviceMode" "CafeServiceMode" NOT NULL,
  "unitPrice" DECIMAL(12, 2) NOT NULL,
  "packagingCharge" DECIMAL(12, 2) NOT NULL DEFAULT 0,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CafeMenuItemPrice_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CafeMenuCategory_organizationId_storeId_id_key" ON "CafeMenuCategory"("organizationId", "storeId", "id");
CREATE UNIQUE INDEX "CafeMenuCategory_storeId_name_key" ON "CafeMenuCategory"("storeId", "name");
CREATE INDEX "CafeMenuCategory_storeId_isActive_sortOrder_idx" ON "CafeMenuCategory"("storeId", "isActive", "sortOrder");

CREATE UNIQUE INDEX "CafeMenuItem_organizationId_storeId_id_key" ON "CafeMenuItem"("organizationId", "storeId", "id");
CREATE UNIQUE INDEX "CafeMenuItem_storeId_productId_key" ON "CafeMenuItem"("storeId", "productId");
CREATE INDEX "CafeMenuItem_storeId_menuCategoryId_isActive_sortOrder_idx" ON "CafeMenuItem"("storeId", "menuCategoryId", "isActive", "sortOrder");
CREATE INDEX "CafeMenuItem_storeId_isAvailable_idx" ON "CafeMenuItem"("storeId", "isAvailable");

CREATE UNIQUE INDEX "CafeMenuItemPrice_menuItemId_channel_serviceMode_key" ON "CafeMenuItemPrice"("menuItemId", "channel", "serviceMode");
CREATE INDEX "CafeMenuItemPrice_storeId_channel_serviceMode_isActive_idx" ON "CafeMenuItemPrice"("storeId", "channel", "serviceMode", "isActive");

ALTER TABLE "CafeMenuCategory"
  ADD CONSTRAINT "CafeMenuCategory_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CafeMenuCategory"
  ADD CONSTRAINT "CafeMenuCategory_organizationId_storeId_fkey"
  FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CafeMenuItem"
  ADD CONSTRAINT "CafeMenuItem_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CafeMenuItem"
  ADD CONSTRAINT "CafeMenuItem_organizationId_storeId_fkey"
  FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CafeMenuItem"
  ADD CONSTRAINT "CafeMenuItem_organizationId_storeId_menuCategoryId_fkey"
  FOREIGN KEY ("organizationId", "storeId", "menuCategoryId") REFERENCES "CafeMenuCategory"("organizationId", "storeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CafeMenuItem"
  ADD CONSTRAINT "CafeMenuItem_organizationId_productId_fkey"
  FOREIGN KEY ("organizationId", "productId") REFERENCES "Product"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CafeMenuItemPrice"
  ADD CONSTRAINT "CafeMenuItemPrice_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CafeMenuItemPrice"
  ADD CONSTRAINT "CafeMenuItemPrice_organizationId_storeId_fkey"
  FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "CafeMenuItemPrice"
  ADD CONSTRAINT "CafeMenuItemPrice_organizationId_storeId_menuItemId_fkey"
  FOREIGN KEY ("organizationId", "storeId", "menuItemId") REFERENCES "CafeMenuItem"("organizationId", "storeId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SaleItem"
  ADD CONSTRAINT "SaleItem_organizationId_storeId_menuItemId_fkey"
  FOREIGN KEY ("organizationId", "storeId", "menuItemId") REFERENCES "CafeMenuItem"("organizationId", "storeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
