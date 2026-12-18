-- Follow-up alignment migration for Phase 1 handoff review disposition
-- Adds EmployeeStoreAssignment, AuthRefreshToken, nullable outlet cutoff/timezone overrides,
-- org-scoped actor FKs on grants/audit, and relaxed Product.mrp/taxRate constraints.

-- Organization cutoff minute (0..1439)
ALTER TABLE "Organization" DROP CONSTRAINT IF EXISTS "Organization_cutoffHour_range";
ALTER TABLE "Organization"
  ADD COLUMN "businessDayCutoffMinute" INTEGER;
UPDATE "Organization"
SET "businessDayCutoffMinute" = "businessDayCutoffHour" * 60
WHERE "businessDayCutoffHour" IS NOT NULL;
ALTER TABLE "Organization" DROP COLUMN "businessDayCutoffHour";
ALTER TABLE "Organization"
  ADD CONSTRAINT "Organization_cutoffMinute_range"
  CHECK ("businessDayCutoffMinute" IS NULL OR ("businessDayCutoffMinute" >= 0 AND "businessDayCutoffMinute" <= 1439));

-- Store nullable timezone & cutoff minute overrides
ALTER TABLE "Store"
  ALTER COLUMN "timezone" DROP NOT NULL,
  ALTER COLUMN "timezone" DROP DEFAULT,
  ADD COLUMN "businessDayCutoffMinute" INTEGER;
ALTER TABLE "Store"
  ADD CONSTRAINT "Store_cutoffMinute_range"
  CHECK ("businessDayCutoffMinute" IS NULL OR ("businessDayCutoffMinute" >= 0 AND "businessDayCutoffMinute" <= 1439));

-- Role.scope nullable for unmapped legacy rows
ALTER TABLE "Role"
  ALTER COLUMN "scope" DROP NOT NULL,
  ALTER COLUMN "scope" DROP DEFAULT;

-- EmployeeStoreAssignment (staff placement independent of login grants)
CREATE TABLE "EmployeeStoreAssignment" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "employeeId" INTEGER NOT NULL,
    "storeId" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeStoreAssignment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EmployeeStoreAssignment_organizationId_storeId_isActive_idx" ON "EmployeeStoreAssignment"("organizationId", "storeId", "isActive");
CREATE UNIQUE INDEX "EmployeeStoreAssignment_organizationId_employeeId_storeId_key" ON "EmployeeStoreAssignment"("organizationId", "employeeId", "storeId");

ALTER TABLE "EmployeeStoreAssignment" ADD CONSTRAINT "EmployeeStoreAssignment_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EmployeeStoreAssignment" ADD CONSTRAINT "EmployeeStoreAssignment_organizationId_employeeId_fkey"
  FOREIGN KEY ("organizationId", "employeeId") REFERENCES "Employee"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EmployeeStoreAssignment" ADD CONSTRAINT "EmployeeStoreAssignment_organizationId_storeId_fkey"
  FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AuthSession + AuthRefreshToken rotation model
DROP INDEX IF EXISTS "AuthSession_refreshTokenHash_key";
DROP INDEX IF EXISTS "AuthSession_familyId_idx";
ALTER TABLE "AuthSession"
  DROP COLUMN "refreshTokenHash",
  DROP COLUMN "familyId",
  DROP COLUMN "replacedBySessionId";

CREATE TABLE "AuthRefreshToken" (
    "id" SERIAL NOT NULL,
    "sessionId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),

    CONSTRAINT "AuthRefreshToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AuthRefreshToken_tokenHash_key" ON "AuthRefreshToken"("tokenHash");
CREATE INDEX "AuthRefreshToken_sessionId_consumedAt_idx" ON "AuthRefreshToken"("sessionId", "consumedAt");

ALTER TABLE "AuthRefreshToken" ADD CONSTRAINT "AuthRefreshToken_sessionId_fkey"
  FOREIGN KEY ("sessionId") REFERENCES "AuthSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Scope actor references on OrganizationRoleAssignment, StoreRoleAssignment, and AuditLog
ALTER TABLE "OrganizationRoleAssignment"
  ADD CONSTRAINT "OrganizationRoleAssignment_org_assignedBy_fkey"
  FOREIGN KEY ("organizationId", "assignedByAdminId") REFERENCES "Admin"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StoreRoleAssignment"
  ADD CONSTRAINT "StoreRoleAssignment_org_assignedBy_fkey"
  FOREIGN KEY ("organizationId", "assignedByAdminId") REFERENCES "Admin"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AuditLog"
  ADD CONSTRAINT "AuditLog_org_actor_fkey"
  FOREIGN KEY ("organizationId", "actorAdminId") REFERENCES "Admin"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Product nullable MRP & nonnegative tax rate check
ALTER TABLE "Product" DROP CONSTRAINT IF EXISTS "Product_non_negative_prices";
ALTER TABLE "Product" ALTER COLUMN "mrp" DROP NOT NULL;
ALTER TABLE "Product"
  ADD CONSTRAINT "Product_non_negative_prices"
  CHECK ("purchasePrice" >= 0 AND "sellingPrice" >= 0 AND ("mrp" IS NULL OR "mrp" >= 0) AND "taxRate" >= 0 AND "minStockLevel" >= 0);
