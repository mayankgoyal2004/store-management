-- Phase 4A Inventory Foundation:
-- Product batch/expiry tracking flags, StockBalance, StockBatch, StockMovement (append-only ledger),
-- and IdempotencyRecord with explicit PostgreSQL CHECK constraints and tenant/outlet composite FKs.

-- CreateEnum
CREATE TYPE "StockBatchStatus" AS ENUM ('ACTIVE', 'QUARANTINED', 'DEPLETED');

-- CreateEnum
CREATE TYPE "StockMovementType" AS ENUM (
  'OPENING',
  'STOCK_IN',
  'PURCHASE_GRN',
  'TRANSFER_IN',
  'RETURN_IN',
  'STOCK_OUT',
  'SALE',
  'TRANSFER_OUT',
  'RETURN_OUT',
  'DAMAGED',
  'EXPIRED',
  'MISSING',
  'ADJUSTMENT'
);

-- CreateEnum
CREATE TYPE "StockReferenceType" AS ENUM (
  'OPENING_IMPORT',
  'MANUAL_ADJUSTMENT',
  'POS_SALE',
  'SALES_RETURN',
  'GOODS_RECEIPT',
  'SUPPLIER_RETURN',
  'STOCK_TRANSFER'
);

-- AlterTable: Product tracking policy flags (default false for existing/new products until explicitly enabled)
ALTER TABLE "Product"
  ADD COLUMN "requiresExpiry" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "trackBatches" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Product"
  ADD CONSTRAINT "Product_requiresExpiry_requires_trackBatches"
  CHECK (NOT "requiresExpiry" OR "trackBatches");

-- CreateTable: StockBalance
CREATE TABLE "StockBalance" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "storeId" INTEGER NOT NULL,
    "productId" INTEGER NOT NULL,
    "onHandQty" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "reservedQty" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "averageCost" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "lastMovementAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockBalance_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StockBalance_non_negative_quantities"
      CHECK ("onHandQty" >= 0 AND "reservedQty" >= 0 AND "reservedQty" <= "onHandQty"),
    CONSTRAINT "StockBalance_non_negative_cost_version"
      CHECK ("averageCost" >= 0 AND "version" >= 1)
);

-- CreateTable: StockBatch
CREATE TABLE "StockBatch" (
    "id" SERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "storeId" INTEGER NOT NULL,
    "productId" INTEGER NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "mfgDate" DATE,
    "expiryDate" DATE,
    "bestBeforeDate" DATE,
    "receivedQty" DECIMAL(12,3) NOT NULL,
    "remainingQty" DECIMAL(12,3) NOT NULL,
    "costPrice" DECIMAL(14,4) NOT NULL,
    "status" "StockBatchStatus" NOT NULL DEFAULT 'ACTIVE',
    "quarantineReason" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockBatch_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StockBatch_non_empty_batchNumber"
      CHECK (length(btrim("batchNumber")) > 0),
    CONSTRAINT "StockBatch_valid_quantities_and_cost"
      CHECK ("receivedQty" > 0 AND "remainingQty" >= 0 AND "remainingQty" <= "receivedQty" AND "costPrice" >= 0),
    CONSTRAINT "StockBatch_valid_dates"
      CHECK (
        ("mfgDate" IS NULL OR "expiryDate" IS NULL OR "expiryDate" >= "mfgDate")
        AND ("mfgDate" IS NULL OR "bestBeforeDate" IS NULL OR "bestBeforeDate" >= "mfgDate")
      ),
    CONSTRAINT "StockBatch_status_consistency"
      CHECK (
        ("status" <> 'DEPLETED' OR "remainingQty" = 0)
        AND ("status" <> 'QUARANTINED' OR ("quarantineReason" IS NOT NULL AND length(btrim("quarantineReason")) > 0))
      )
);

-- CreateTable: StockMovement (Append-Only Ledger)
CREATE TABLE "StockMovement" (
    "id" BIGSERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "storeId" INTEGER NOT NULL,
    "productId" INTEGER NOT NULL,
    "batchId" INTEGER,
    "movementType" "StockMovementType" NOT NULL,
    "previousQty" DECIMAL(12,3) NOT NULL,
    "movementQty" DECIMAL(12,3) NOT NULL,
    "updatedQty" DECIMAL(12,3) NOT NULL,
    "batchPreviousQty" DECIMAL(12,3),
    "batchUpdatedQty" DECIMAL(12,3),
    "unitCost" DECIMAL(14,4) NOT NULL,
    "reason" TEXT NOT NULL,
    "referenceType" "StockReferenceType",
    "referenceId" TEXT,
    "referenceNo" TEXT,
    "idempotencyKey" TEXT,
    "actorAdminId" INTEGER NOT NULL,
    "actorName" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "businessDate" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StockMovement_non_empty_reason_and_actor"
      CHECK (length(btrim("reason")) > 0 AND length(btrim("actorName")) > 0),
    CONSTRAINT "StockMovement_balance_math"
      CHECK ("movementQty" <> 0 AND "previousQty" >= 0 AND "updatedQty" >= 0 AND "updatedQty" = "previousQty" + "movementQty" AND "unitCost" >= 0),
    CONSTRAINT "StockMovement_direction_matches_type"
      CHECK (
        ("movementType" NOT IN ('OPENING', 'STOCK_IN', 'PURCHASE_GRN', 'TRANSFER_IN', 'RETURN_IN') OR "movementQty" > 0)
        AND ("movementType" NOT IN ('STOCK_OUT', 'SALE', 'TRANSFER_OUT', 'RETURN_OUT', 'DAMAGED', 'EXPIRED', 'MISSING') OR "movementQty" < 0)
      ),
    CONSTRAINT "StockMovement_batch_snapshots_consistency"
      CHECK (
        ("batchId" IS NULL AND "batchPreviousQty" IS NULL AND "batchUpdatedQty" IS NULL)
        OR (
          "batchId" IS NOT NULL
          AND "batchPreviousQty" IS NOT NULL
          AND "batchUpdatedQty" IS NOT NULL
          AND "batchPreviousQty" >= 0
          AND "batchUpdatedQty" >= 0
          AND "batchUpdatedQty" = "batchPreviousQty" + "movementQty"
        )
      )
);

-- CreateTable: IdempotencyRecord
CREATE TABLE "IdempotencyRecord" (
    "id" BIGSERIAL NOT NULL,
    "organizationId" INTEGER NOT NULL,
    "storeId" INTEGER,
    "scopeKey" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "actorAdminId" INTEGER NOT NULL,
    "responseStatus" INTEGER,
    "responseBody" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),

    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "IdempotencyRecord_non_empty_fields"
      CHECK (
        length(btrim("scopeKey")) > 0
        AND length(btrim("operation")) > 0
        AND length(btrim("idempotencyKey")) BETWEEN 1 AND 128
        AND length(btrim("requestHash")) > 0
      )
);

-- CreateIndex
CREATE INDEX "StockBalance_organizationId_storeId_onHandQty_idx" ON "StockBalance"("organizationId", "storeId", "onHandQty");
CREATE INDEX "StockBalance_organizationId_productId_idx" ON "StockBalance"("organizationId", "productId");
CREATE UNIQUE INDEX "StockBalance_storeId_productId_key" ON "StockBalance"("storeId", "productId");
CREATE UNIQUE INDEX "StockBalance_organizationId_storeId_productId_key" ON "StockBalance"("organizationId", "storeId", "productId");

CREATE INDEX "StockBatch_storeId_productId_status_expiryDate_receivedAt_i_idx" ON "StockBatch"("storeId", "productId", "status", "expiryDate", "receivedAt", "id");
CREATE INDEX "StockBatch_organizationId_storeId_expiryDate_idx" ON "StockBatch"("organizationId", "storeId", "expiryDate");
CREATE UNIQUE INDEX "StockBatch_storeId_productId_batchNumber_key" ON "StockBatch"("storeId", "productId", "batchNumber");
CREATE UNIQUE INDEX "StockBatch_organizationId_storeId_productId_id_key" ON "StockBatch"("organizationId", "storeId", "productId", "id");

CREATE INDEX "StockMovement_storeId_productId_id_idx" ON "StockMovement"("storeId", "productId", "id");
CREATE INDEX "StockMovement_storeId_businessDate_id_idx" ON "StockMovement"("storeId", "businessDate", "id");
CREATE INDEX "StockMovement_organizationId_storeId_movementType_occurredA_idx" ON "StockMovement"("organizationId", "storeId", "movementType", "occurredAt");
CREATE INDEX "StockMovement_batchId_id_idx" ON "StockMovement"("batchId", "id");
CREATE INDEX "StockMovement_referenceType_referenceId_idx" ON "StockMovement"("referenceType", "referenceId");

CREATE INDEX "IdempotencyRecord_expiresAt_idx" ON "IdempotencyRecord"("expiresAt");
CREATE UNIQUE INDEX "IdempotencyRecord_organizationId_scopeKey_operation_idempot_key" ON "IdempotencyRecord"("organizationId", "scopeKey", "operation", "idempotencyKey");

-- AddForeignKey
ALTER TABLE "StockBalance" ADD CONSTRAINT "StockBalance_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockBalance" ADD CONSTRAINT "StockBalance_organizationId_storeId_fkey"
  FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockBalance" ADD CONSTRAINT "StockBalance_organizationId_productId_fkey"
  FOREIGN KEY ("organizationId", "productId") REFERENCES "Product"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StockBatch" ADD CONSTRAINT "StockBatch_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockBatch" ADD CONSTRAINT "StockBatch_organizationId_storeId_fkey"
  FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockBatch" ADD CONSTRAINT "StockBatch_organizationId_productId_fkey"
  FOREIGN KEY ("organizationId", "productId") REFERENCES "Product"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockBatch" ADD CONSTRAINT "StockBatch_organizationId_storeId_productId_fkey"
  FOREIGN KEY ("organizationId", "storeId", "productId") REFERENCES "StockBalance"("organizationId", "storeId", "productId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_organizationId_storeId_fkey"
  FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_organizationId_productId_fkey"
  FOREIGN KEY ("organizationId", "productId") REFERENCES "Product"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_organizationId_storeId_productId_fkey"
  FOREIGN KEY ("organizationId", "storeId", "productId") REFERENCES "StockBalance"("organizationId", "storeId", "productId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_organizationId_storeId_productId_batchId_fkey"
  FOREIGN KEY ("organizationId", "storeId", "productId", "batchId") REFERENCES "StockBatch"("organizationId", "storeId", "productId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_organizationId_actorAdminId_fkey"
  FOREIGN KEY ("organizationId", "actorAdminId") REFERENCES "Admin"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "IdempotencyRecord" ADD CONSTRAINT "IdempotencyRecord_organizationId_fkey"
  FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "IdempotencyRecord" ADD CONSTRAINT "IdempotencyRecord_organizationId_storeId_fkey"
  FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "IdempotencyRecord" ADD CONSTRAINT "IdempotencyRecord_organizationId_actorAdminId_fkey"
  FOREIGN KEY ("organizationId", "actorAdminId") REFERENCES "Admin"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
