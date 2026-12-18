-- Phase 1 ERP Foundation Migration (Additive & Safe Upgrade from 20260801143405_init)

-- CreateEnum
CREATE TYPE "RoleScope" AS ENUM ('ORGANIZATION', 'STORE');

-- CreateEnum
CREATE TYPE "ShiftStatus" AS ENUM ('SCHEDULED', 'COMPLETED', 'ABSENT', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ProductUnit" AS ENUM ('PCS', 'KG', 'G', 'L', 'ML', 'PACK', 'BOX', 'DOZEN');

-- CreateEnum
CREATE TYPE "MembershipTier" AS ENUM ('REGULAR', 'SILVER', 'GOLD', 'PLATINUM');

-- AlterEnum Action (map legacy values safely)
BEGIN;
CREATE TYPE "Action_new" AS ENUM ('CREATE', 'READ', 'UPDATE', 'DELETE', 'APPROVE', 'REJECT', 'EXPORT', 'ARCHIVE');
ALTER TABLE "Permission" ALTER COLUMN "action" TYPE "Action_new" USING (
  CASE "action"::text
    WHEN 'PUBLISH' THEN 'UPDATE'
    WHEN 'RESTORE' THEN 'UPDATE'
    WHEN 'IMPERSONATE' THEN 'READ'
    ELSE "action"::text
  END::"Action_new"
);
ALTER TYPE "Action" RENAME TO "Action_old";
ALTER TYPE "Action_new" RENAME TO "Action";
DROP TYPE "public"."Action_old";
COMMIT;

-- AlterEnum Resource (remove non-ERP starter rows cleanly before enum swap)
BEGIN;
DELETE FROM "RolePermission"
WHERE "permissionId" IN (
  SELECT "id" FROM "Permission"
  WHERE "resource"::text NOT IN ('ADMIN', 'ROLE', 'PERMISSION', 'CUSTOMER', 'REPORT', 'DASHBOARD', 'SETTING')
);
DELETE FROM "AdminPermission"
WHERE "permissionId" IN (
  SELECT "id" FROM "Permission"
  WHERE "resource"::text NOT IN ('ADMIN', 'ROLE', 'PERMISSION', 'CUSTOMER', 'REPORT', 'DASHBOARD', 'SETTING')
);
DELETE FROM "Permission"
WHERE "resource"::text NOT IN ('ADMIN', 'ROLE', 'PERMISSION', 'CUSTOMER', 'REPORT', 'DASHBOARD', 'SETTING');

CREATE TYPE "Resource_new" AS ENUM (
  'ORGANIZATION', 'STORE', 'ADMIN', 'EMPLOYEE', 'SHIFT', 'ROLE', 'PERMISSION',
  'CATEGORY', 'BRAND', 'PRODUCT', 'STORE_PRODUCT', 'SUPPLIER', 'CUSTOMER',
  'AUDIT_LOG', 'SETTING', 'REPORT', 'DASHBOARD', 'STOCK', 'POS_REGISTER',
  'SALE', 'RETURN', 'PURCHASE_ORDER', 'TRANSFER', 'EXPENSE'
);
ALTER TABLE "Permission" ALTER COLUMN "resource" TYPE "Resource_new" USING ("resource"::text::"Resource_new");
ALTER TYPE "Resource" RENAME TO "Resource_old";
ALTER TYPE "Resource_new" RENAME TO "Resource";
DROP TYPE "public"."Resource_old";
COMMIT;

-- AlterEnum RoleType (map starter role types to ERP role types)
BEGIN;
CREATE TYPE "RoleType_new" AS ENUM ('SUPER_ADMIN', 'STORE_OWNER', 'STORE_MANAGER', 'CASHIER', 'INVENTORY_MANAGER', 'ACCOUNTANT');
ALTER TABLE "Role" ALTER COLUMN "roleType" TYPE "RoleType_new" USING (
  CASE "roleType"::text
    WHEN 'SYSTEM_ADMIN' THEN 'SUPER_ADMIN'
    WHEN 'INTERNAL_ADMIN' THEN 'STORE_OWNER'
    WHEN 'OPERATIONS_MANAGER' THEN 'STORE_MANAGER'
    WHEN 'FINANCE_MANAGER' THEN 'ACCOUNTANT'
    WHEN 'PRODUCT_MANAGER' THEN 'INVENTORY_MANAGER'
    ELSE 'CASHIER'
  END::"RoleType_new"
);
ALTER TYPE "RoleType" RENAME TO "RoleType_old";
ALTER TYPE "RoleType_new" RENAME TO "RoleType";
DROP TYPE "public"."RoleType_old";
COMMIT;

-- CreateTable Organization first so existing Admin rows can be backfilled
CREATE TABLE "Organization" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tagline" TEXT,
    "gstin" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "businessDayCutoffHour" INTEGER NOT NULL DEFAULT 4,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Organization_cutoffHour_range" CHECK ("businessDayCutoffHour" >= 0 AND "businessDayCutoffHour" <= 23)
);

CREATE UNIQUE INDEX "Organization_code_key" ON "Organization"("code");

-- AlterTable Admin (additive nullable first, backfill if existing rows exist, then NOT NULL)
ALTER TABLE "Admin"
  ADD COLUMN "lastLoginAt" TIMESTAMP(3),
  ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "organizationId" INTEGER,
  ALTER COLUMN "roleId" DROP NOT NULL;

DO $$
DECLARE
  v_org_id INTEGER;
BEGIN
  IF EXISTS (SELECT 1 FROM "Admin") THEN
    INSERT INTO "Organization" ("code", "name", "updatedAt")
    VALUES ('FRESHMART', 'FreshMart Retail', CURRENT_TIMESTAMP)
    ON CONFLICT ("code") DO NOTHING;

    SELECT "id" INTO v_org_id FROM "Organization" WHERE "code" = 'FRESHMART' LIMIT 1;

    UPDATE "Admin"
    SET "organizationId" = v_org_id
    WHERE "organizationId" IS NULL;
  END IF;
END $$;

ALTER TABLE "Admin" ALTER COLUMN "organizationId" SET NOT NULL;

-- AlterTable Role
ALTER TABLE "Role"
  ADD COLUMN "isSystem" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "scope" "RoleScope" NOT NULL DEFAULT 'STORE';

UPDATE "Role"
SET "scope" = 'ORGANIZATION'
WHERE "roleType" IN ('SUPER_ADMIN', 'STORE_OWNER');

-- CreateTable Store
CREATE TABLE "Store" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "gstin" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "is24x7" BOOLEAN NOT NULL DEFAULT true,
    "openedAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Store_pkey" PRIMARY KEY ("id")
);

-- CreateTable Employee
CREATE TABLE "Employee" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "adminId" INTEGER,
    "primaryStoreId" INTEGER,
    "employeeCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "phone" TEXT NOT NULL,
    "designation" TEXT,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Employee_pkey" PRIMARY KEY ("id")
);

-- CreateTable ShiftTemplate
CREATE TABLE "ShiftTemplate" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "crossesMidnight" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShiftTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable StaffShift
CREATE TABLE "StaffShift" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "storeId" INTEGER NOT NULL,
    "employeeId" INTEGER NOT NULL,
    "shiftTemplateId" INTEGER,
    "businessDate" DATE NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "status" "ShiftStatus" NOT NULL DEFAULT 'SCHEDULED',
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffShift_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StaffShift_endsAt_after_startsAt" CHECK ("endsAt" > "startsAt")
);

-- CreateTable OrganizationRoleAssignment
CREATE TABLE "OrganizationRoleAssignment" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "adminId" INTEGER NOT NULL,
    "roleId" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "assignedByAdminId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrganizationRoleAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable StoreRoleAssignment
CREATE TABLE "StoreRoleAssignment" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "storeId" INTEGER NOT NULL,
    "adminId" INTEGER NOT NULL,
    "roleId" INTEGER NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "assignedByAdminId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreRoleAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable AuthSession
CREATE TABLE "AuthSession" (
    "id" TEXT NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "adminId" INTEGER NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "revokeReason" TEXT,
    "replacedBySessionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable AuditLog
CREATE TABLE "AuditLog" (
    "id" BIGSERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "storeId" INTEGER,
    "actorAdminId" INTEGER,
    "actorRole" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "ipAddress" TEXT,
    "summary" TEXT NOT NULL,
    "changes" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable Category
CREATE TABLE "Category" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "defaultGstRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable Brand
CREATE TABLE "Brand" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "country" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Brand_pkey" PRIMARY KEY ("id")
);

-- CreateTable Product
CREATE TABLE "Product" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "categoryId" INTEGER NOT NULL,
    "brandId" INTEGER NOT NULL,
    "sku" TEXT NOT NULL,
    "barcode" TEXT,
    "name" TEXT NOT NULL,
    "variant" TEXT,
    "baseUnit" "ProductUnit" NOT NULL DEFAULT 'PCS',
    "isWeightBased" BOOLEAN NOT NULL DEFAULT false,
    "purchasePrice" DECIMAL(12,2) NOT NULL,
    "sellingPrice" DECIMAL(12,2) NOT NULL,
    "mrp" DECIMAL(12,2) NOT NULL,
    "taxRate" DECIMAL(5,2) NOT NULL,
    "minStockLevel" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "imageUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Product_non_negative_prices" CHECK ("purchasePrice" >= 0 AND "sellingPrice" >= 0 AND "mrp" >= 0 AND "taxRate" >= 0 AND "taxRate" <= 28 AND "minStockLevel" >= 0)
);

-- CreateTable StoreProduct
CREATE TABLE "StoreProduct" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "storeId" INTEGER NOT NULL,
    "productId" INTEGER NOT NULL,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "sellingPriceOverride" DECIMAL(12,2),
    "minStockLevelOverride" DECIMAL(12,3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreProduct_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StoreProduct_non_negative_overrides" CHECK (("sellingPriceOverride" IS NULL OR "sellingPriceOverride" >= 0) AND ("minStockLevelOverride" IS NULL OR "minStockLevelOverride" >= 0))
);

-- CreateTable Supplier
CREATE TABLE "Supplier" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contactPerson" TEXT,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "address" TEXT,
    "gstin" TEXT,
    "paymentTerms" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Supplier_pkey" PRIMARY KEY ("id")
);

-- CreateTable Customer
CREATE TABLE "Customer" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "address" TEXT,
    "membershipTier" "MembershipTier" NOT NULL DEFAULT 'REGULAR',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Store_organizationId_isActive_idx" ON "Store"("organizationId", "isActive");
CREATE UNIQUE INDEX "Store_organizationId_id_key" ON "Store"("organizationId", "id");
CREATE UNIQUE INDEX "Store_organizationId_code_key" ON "Store"("organizationId", "code");

CREATE UNIQUE INDEX "Employee_adminId_key" ON "Employee"("adminId");
CREATE INDEX "Employee_organizationId_primaryStoreId_isActive_idx" ON "Employee"("organizationId", "primaryStoreId", "isActive");
CREATE UNIQUE INDEX "Employee_organizationId_id_key" ON "Employee"("organizationId", "id");
CREATE UNIQUE INDEX "Employee_organizationId_employeeCode_key" ON "Employee"("organizationId", "employeeCode");
CREATE UNIQUE INDEX "Employee_organizationId_phone_key" ON "Employee"("organizationId", "phone");

CREATE UNIQUE INDEX "ShiftTemplate_organizationId_id_key" ON "ShiftTemplate"("organizationId", "id");
CREATE UNIQUE INDEX "ShiftTemplate_organizationId_name_key" ON "ShiftTemplate"("organizationId", "name");

CREATE INDEX "StaffShift_storeId_businessDate_idx" ON "StaffShift"("storeId", "businessDate");
CREATE INDEX "StaffShift_employeeId_startsAt_idx" ON "StaffShift"("employeeId", "startsAt");

CREATE INDEX "OrganizationRoleAssignment_adminId_isActive_idx" ON "OrganizationRoleAssignment"("adminId", "isActive");
CREATE UNIQUE INDEX "OrganizationRoleAssignment_organizationId_adminId_roleId_key" ON "OrganizationRoleAssignment"("organizationId", "adminId", "roleId");

CREATE INDEX "StoreRoleAssignment_adminId_isActive_idx" ON "StoreRoleAssignment"("adminId", "isActive");
CREATE INDEX "StoreRoleAssignment_storeId_isActive_idx" ON "StoreRoleAssignment"("storeId", "isActive");
CREATE UNIQUE INDEX "StoreRoleAssignment_storeId_adminId_roleId_key" ON "StoreRoleAssignment"("storeId", "adminId", "roleId");

CREATE UNIQUE INDEX "AuthSession_refreshTokenHash_key" ON "AuthSession"("refreshTokenHash");
CREATE INDEX "AuthSession_adminId_revokedAt_expiresAt_idx" ON "AuthSession"("adminId", "revokedAt", "expiresAt");
CREATE INDEX "AuthSession_familyId_idx" ON "AuthSession"("familyId");

CREATE INDEX "AuditLog_organizationId_createdAt_idx" ON "AuditLog"("organizationId", "createdAt");
CREATE INDEX "AuditLog_storeId_createdAt_idx" ON "AuditLog"("storeId", "createdAt");
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");
CREATE INDEX "AuditLog_requestId_idx" ON "AuditLog"("requestId");

CREATE UNIQUE INDEX "Category_organizationId_id_key" ON "Category"("organizationId", "id");
CREATE UNIQUE INDEX "Category_organizationId_slug_key" ON "Category"("organizationId", "slug");
CREATE UNIQUE INDEX "Category_organizationId_name_key" ON "Category"("organizationId", "name");

CREATE UNIQUE INDEX "Brand_organizationId_id_key" ON "Brand"("organizationId", "id");
CREATE UNIQUE INDEX "Brand_organizationId_name_key" ON "Brand"("organizationId", "name");

CREATE INDEX "Product_organizationId_isActive_categoryId_idx" ON "Product"("organizationId", "isActive", "categoryId");
CREATE UNIQUE INDEX "Product_organizationId_id_key" ON "Product"("organizationId", "id");
CREATE UNIQUE INDEX "Product_organizationId_sku_key" ON "Product"("organizationId", "sku");
CREATE UNIQUE INDEX "Product_org_sku_ci_unique" ON "Product"("organizationId", UPPER(TRIM("sku")));
CREATE UNIQUE INDEX "Product_org_barcode_unique" ON "Product"("organizationId", "barcode") WHERE "barcode" IS NOT NULL;

CREATE INDEX "StoreProduct_storeId_isAvailable_idx" ON "StoreProduct"("storeId", "isAvailable");
CREATE UNIQUE INDEX "StoreProduct_storeId_productId_key" ON "StoreProduct"("storeId", "productId");

CREATE INDEX "Supplier_organizationId_isActive_idx" ON "Supplier"("organizationId", "isActive");
CREATE UNIQUE INDEX "Supplier_organizationId_id_key" ON "Supplier"("organizationId", "id");
CREATE UNIQUE INDEX "Supplier_organizationId_code_key" ON "Supplier"("organizationId", "code");

CREATE UNIQUE INDEX "Customer_organizationId_id_key" ON "Customer"("organizationId", "id");
CREATE UNIQUE INDEX "Customer_organizationId_code_key" ON "Customer"("organizationId", "code");
CREATE UNIQUE INDEX "Customer_organizationId_phone_key" ON "Customer"("organizationId", "phone");

CREATE INDEX "Admin_organizationId_isActive_isDeleted_idx" ON "Admin"("organizationId", "isActive", "isDeleted");
CREATE UNIQUE INDEX "Admin_organizationId_id_key" ON "Admin"("organizationId", "id");

-- AddForeignKey
ALTER TABLE "Store" ADD CONSTRAINT "Store_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Admin" ADD CONSTRAINT "Admin_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Employee" ADD CONSTRAINT "Employee_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_adminId_fkey" FOREIGN KEY ("adminId") REFERENCES "Admin"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_primaryStoreId_fkey" FOREIGN KEY ("primaryStoreId") REFERENCES "Store"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_org_admin_fkey" FOREIGN KEY ("organizationId", "adminId") REFERENCES "Admin"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_org_primaryStore_fkey" FOREIGN KEY ("organizationId", "primaryStoreId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ShiftTemplate" ADD CONSTRAINT "ShiftTemplate_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StaffShift" ADD CONSTRAINT "StaffShift_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StaffShift" ADD CONSTRAINT "StaffShift_organizationId_storeId_fkey" FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StaffShift" ADD CONSTRAINT "StaffShift_organizationId_employeeId_fkey" FOREIGN KEY ("organizationId", "employeeId") REFERENCES "Employee"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StaffShift" ADD CONSTRAINT "StaffShift_shiftTemplateId_fkey" FOREIGN KEY ("shiftTemplateId") REFERENCES "ShiftTemplate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StaffShift" ADD CONSTRAINT "StaffShift_org_template_fkey" FOREIGN KEY ("organizationId", "shiftTemplateId") REFERENCES "ShiftTemplate"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "OrganizationRoleAssignment" ADD CONSTRAINT "OrganizationRoleAssignment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OrganizationRoleAssignment" ADD CONSTRAINT "OrganizationRoleAssignment_organizationId_adminId_fkey" FOREIGN KEY ("organizationId", "adminId") REFERENCES "Admin"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OrganizationRoleAssignment" ADD CONSTRAINT "OrganizationRoleAssignment_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "OrganizationRoleAssignment" ADD CONSTRAINT "OrganizationRoleAssignment_assignedByAdminId_fkey" FOREIGN KEY ("assignedByAdminId") REFERENCES "Admin"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "StoreRoleAssignment" ADD CONSTRAINT "StoreRoleAssignment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StoreRoleAssignment" ADD CONSTRAINT "StoreRoleAssignment_organizationId_storeId_fkey" FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StoreRoleAssignment" ADD CONSTRAINT "StoreRoleAssignment_organizationId_adminId_fkey" FOREIGN KEY ("organizationId", "adminId") REFERENCES "Admin"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StoreRoleAssignment" ADD CONSTRAINT "StoreRoleAssignment_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StoreRoleAssignment" ADD CONSTRAINT "StoreRoleAssignment_assignedByAdminId_fkey" FOREIGN KEY ("assignedByAdminId") REFERENCES "Admin"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AuthSession" ADD CONSTRAINT "AuthSession_organizationId_adminId_fkey" FOREIGN KEY ("organizationId", "adminId") REFERENCES "Admin"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_org_store_fkey" FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorAdminId_fkey" FOREIGN KEY ("actorAdminId") REFERENCES "Admin"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Category" ADD CONSTRAINT "Category_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Brand" ADD CONSTRAINT "Brand_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Product" ADD CONSTRAINT "Product_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Product" ADD CONSTRAINT "Product_organizationId_categoryId_fkey" FOREIGN KEY ("organizationId", "categoryId") REFERENCES "Category"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Product" ADD CONSTRAINT "Product_organizationId_brandId_fkey" FOREIGN KEY ("organizationId", "brandId") REFERENCES "Brand"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StoreProduct" ADD CONSTRAINT "StoreProduct_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StoreProduct" ADD CONSTRAINT "StoreProduct_organizationId_storeId_fkey" FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StoreProduct" ADD CONSTRAINT "StoreProduct_organizationId_productId_fkey" FOREIGN KEY ("organizationId", "productId") REFERENCES "Product"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Supplier" ADD CONSTRAINT "Supplier_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill OrganizationRoleAssignment from existing Admin.roleId rows
INSERT INTO "OrganizationRoleAssignment" ("organizationId", "adminId", "roleId", "isActive", "updatedAt")
SELECT a."organizationId", a."id", a."roleId", a."isActive", CURRENT_TIMESTAMP
FROM "Admin" a
WHERE a."roleId" IS NOT NULL
ON CONFLICT ("organizationId", "adminId", "roleId") DO NOTHING;
