-- Deactivate unreviewed legacy-migrated organization grants and any wrong-scope org grants.
-- Prevents legacy INTERNAL_ADMIN accounts from silently gaining chain-wide STORE_OWNER access
-- and prevents STORE-scoped roles from remaining active inside OrganizationRoleAssignment.

UPDATE "OrganizationRoleAssignment" ora
SET "isActive" = false,
    "updatedAt" = CURRENT_TIMESTAMP
FROM "Role" r
WHERE ora."roleId" = r."id"
  AND ora."isActive" = true
  AND (r."scope" IS NULL OR r."scope" <> 'ORGANIZATION');

UPDATE "OrganizationRoleAssignment" ora
SET "isActive" = false,
    "updatedAt" = CURRENT_TIMESTAMP
FROM "Admin" a
WHERE ora."adminId" = a."id"
  AND ora."isActive" = true
  AND a."roleId" IS NOT NULL;
