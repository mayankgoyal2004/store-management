-- Billing counter (till) ↔ cashier assignments
CREATE TABLE "RegisterAssignment" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "storeId" INTEGER NOT NULL,
    "registerId" INTEGER NOT NULL,
    "adminId" INTEGER NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "RegisterAssignment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "RegisterAssignment_registerId_adminId_key" ON "RegisterAssignment"("registerId", "adminId");
CREATE INDEX "RegisterAssignment_storeId_isActive_idx" ON "RegisterAssignment"("storeId", "isActive");
CREATE INDEX "RegisterAssignment_adminId_isActive_idx" ON "RegisterAssignment"("adminId", "isActive");

ALTER TABLE "RegisterAssignment" ADD CONSTRAINT "RegisterAssignment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RegisterAssignment" ADD CONSTRAINT "RegisterAssignment_organizationId_storeId_fkey" FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RegisterAssignment" ADD CONSTRAINT "RegisterAssignment_organizationId_storeId_registerId_fkey" FOREIGN KEY ("organizationId", "storeId", "registerId") REFERENCES "Register"("organizationId", "storeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RegisterAssignment" ADD CONSTRAINT "RegisterAssignment_organizationId_adminId_fkey" FOREIGN KEY ("organizationId", "adminId") REFERENCES "Admin"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
