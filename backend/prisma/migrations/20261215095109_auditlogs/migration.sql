-- DropForeignKey
ALTER TABLE "AuditLog" DROP CONSTRAINT IF EXISTS "AuditLog_org_actor_fkey";

-- DropForeignKey
ALTER TABLE "AuditLog" DROP CONSTRAINT IF EXISTS "AuditLog_org_store_fkey";

-- DropForeignKey
ALTER TABLE "Employee" DROP CONSTRAINT IF EXISTS "Employee_org_admin_fkey";

-- DropForeignKey
ALTER TABLE "Employee" DROP CONSTRAINT IF EXISTS "Employee_org_primaryStore_fkey";

-- DropForeignKey
ALTER TABLE "OrganizationRoleAssignment" DROP CONSTRAINT IF EXISTS "OrganizationRoleAssignment_org_assignedBy_fkey";

-- DropForeignKey
ALTER TABLE "StaffShift" DROP CONSTRAINT IF EXISTS "StaffShift_org_template_fkey";

-- DropForeignKey
ALTER TABLE "StoreRoleAssignment" DROP CONSTRAINT IF EXISTS "StoreRoleAssignment_org_assignedBy_fkey";

-- AlterTable
ALTER TABLE "StockBalance" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "StockBatch" ALTER COLUMN "updatedAt" DROP DEFAULT;
