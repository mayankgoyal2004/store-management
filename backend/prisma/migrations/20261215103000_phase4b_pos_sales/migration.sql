-- CreateEnum
CREATE TYPE "RegisterSessionStatus" AS ENUM ('OPEN', 'CLOSED', 'FORCE_CLOSED');
CREATE TYPE "CashDrawerEventType" AS ENUM ('PAID_IN', 'PAID_OUT', 'SAFE_DROP');
CREATE TYPE "DocumentSequenceType" AS ENUM ('SALE_INVOICE', 'SALES_RETURN');
CREATE TYPE "SaleStatus" AS ENUM ('COMPLETED', 'PARTIAL_RETURN', 'RETURNED');
CREATE TYPE "TenderMethod" AS ENUM ('CASH', 'UPI', 'CARD');
CREATE TYPE "PaymentStatus" AS ENUM ('CAPTURED');
CREATE TYPE "SalesReturnStatus" AS ENUM ('COMPLETED');
CREATE TYPE "ReturnDisposition" AS ENUM ('RESTOCKABLE', 'DAMAGED_DISPOSE', 'EXPIRED_DISPOSE');

-- AlterTable Product
ALTER TABLE "Product" ADD COLUMN IF NOT EXISTS "hsnCode" TEXT;

-- AlterTable StockMovement: composite unique key for allocation/return references
CREATE UNIQUE INDEX "StockMovement_organizationId_storeId_productId_id_key"
  ON "StockMovement"("organizationId", "storeId", "productId", "id");

-- CreateTable Register
CREATE TABLE "Register" (
  "id" SERIAL NOT NULL,
  "organizationId" INTEGER NOT NULL,
  "storeId" INTEGER NOT NULL,
  "code" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Register_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Register_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Register_organizationId_storeId_fkey" FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Register_organizationId_storeId_id_key" ON "Register"("organizationId", "storeId", "id");
CREATE UNIQUE INDEX "Register_storeId_code_key" ON "Register"("storeId", "code");
CREATE INDEX "Register_storeId_isActive_idx" ON "Register"("storeId", "isActive");

-- CreateTable RegisterSession
CREATE TABLE "RegisterSession" (
  "id" SERIAL NOT NULL,
  "organizationId" INTEGER NOT NULL,
  "storeId" INTEGER NOT NULL,
  "registerId" INTEGER NOT NULL,
  "openedByAdminId" INTEGER NOT NULL,
  "closedByAdminId" INTEGER,
  "status" "RegisterSessionStatus" NOT NULL DEFAULT 'OPEN',
  "openingBusinessDate" DATE NOT NULL,
  "closingBusinessDate" DATE,
  "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "closedAt" TIMESTAMP(3),
  "openingFloat" DECIMAL(12,2) NOT NULL,
  "cashSalesTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "cashRefundsTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "paidInTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "paidOutTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "expectedClosingCash" DECIMAL(12,2),
  "actualClosingCash" DECIMAL(12,2),
  "varianceAmount" DECIMAL(12,2),
  "closeNotes" TEXT,
  "openIdempotencyKey" TEXT NOT NULL,
  "closeIdempotencyKey" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RegisterSession_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RegisterSession_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RegisterSession_organizationId_storeId_fkey" FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RegisterSession_org_store_register_fkey" FOREIGN KEY ("organizationId", "storeId", "registerId") REFERENCES "Register"("organizationId", "storeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RegisterSession_openedBy_fkey" FOREIGN KEY ("organizationId", "openedByAdminId") REFERENCES "Admin"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RegisterSession_closedBy_fkey" FOREIGN KEY ("organizationId", "closedByAdminId") REFERENCES "Admin"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RegisterSession_nonneg_chk" CHECK ("openingFloat" >= 0 AND "cashSalesTotal" >= 0 AND "cashRefundsTotal" >= 0 AND "paidInTotal" >= 0 AND "paidOutTotal" >= 0),
  CONSTRAINT "RegisterSession_actual_chk" CHECK ("actualClosingCash" IS NULL OR "actualClosingCash" >= 0),
  CONSTRAINT "RegisterSession_solvency_chk" CHECK (("openingFloat" + "cashSalesTotal" - "cashRefundsTotal" + "paidInTotal" - "paidOutTotal") >= 0),
  CONSTRAINT "RegisterSession_state_chk" CHECK (
    (
      "status" = 'OPEN'
      AND "closedAt" IS NULL
      AND "closedByAdminId" IS NULL
      AND "closingBusinessDate" IS NULL
      AND "expectedClosingCash" IS NULL
      AND "actualClosingCash" IS NULL
      AND "varianceAmount" IS NULL
    )
    OR (
      "status" IN ('CLOSED', 'FORCE_CLOSED')
      AND "closedAt" IS NOT NULL
      AND "closedAt" >= "openedAt"
      AND "closedByAdminId" IS NOT NULL
      AND "closingBusinessDate" IS NOT NULL
      AND "expectedClosingCash" IS NOT NULL
      AND "actualClosingCash" IS NOT NULL
      AND "varianceAmount" IS NOT NULL
      AND "expectedClosingCash" = ("openingFloat" + "cashSalesTotal" - "cashRefundsTotal" + "paidInTotal" - "paidOutTotal")
      AND "varianceAmount" = ("actualClosingCash" - "expectedClosingCash")
      AND (("varianceAmount" = 0 AND "status" <> 'FORCE_CLOSED') OR ("closeNotes" IS NOT NULL AND length(btrim("closeNotes")) > 0))
    )
  )
);
CREATE UNIQUE INDEX "RegisterSession_one_open_per_register" ON "RegisterSession"("registerId") WHERE "status" = 'OPEN';
CREATE UNIQUE INDEX "RegisterSession_organizationId_storeId_id_key" ON "RegisterSession"("organizationId", "storeId", "id");
CREATE UNIQUE INDEX "RegisterSession_organizationId_storeId_registerId_id_key" ON "RegisterSession"("organizationId", "storeId", "registerId", "id");
CREATE UNIQUE INDEX "RegisterSession_storeId_openIdempotencyKey_key" ON "RegisterSession"("storeId", "openIdempotencyKey");
CREATE UNIQUE INDEX "RegisterSession_storeId_closeIdempotencyKey_key" ON "RegisterSession"("storeId", "closeIdempotencyKey");
CREATE INDEX "RegisterSession_storeId_status_openedAt_idx" ON "RegisterSession"("storeId", "status", "openedAt");

-- CreateTable RegisterCashEvent
CREATE TABLE "RegisterCashEvent" (
  "id" BIGSERIAL NOT NULL,
  "organizationId" INTEGER NOT NULL,
  "storeId" INTEGER NOT NULL,
  "registerSessionId" INTEGER NOT NULL,
  "eventType" "CashDrawerEventType" NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "reason" TEXT NOT NULL,
  "actorAdminId" INTEGER NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "businessDate" DATE NOT NULL,
  CONSTRAINT "RegisterCashEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RegisterCashEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RegisterCashEvent_organizationId_storeId_fkey" FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RegisterCashEvent_session_fkey" FOREIGN KEY ("organizationId", "storeId", "registerSessionId") REFERENCES "RegisterSession"("organizationId", "storeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RegisterCashEvent_actor_fkey" FOREIGN KEY ("organizationId", "actorAdminId") REFERENCES "Admin"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RegisterCashEvent_amount_chk" CHECK ("amount" > 0),
  CONSTRAINT "RegisterCashEvent_reason_chk" CHECK (length(btrim("reason")) > 0)
);
CREATE UNIQUE INDEX "RegisterCashEvent_storeId_idempotencyKey_key" ON "RegisterCashEvent"("storeId", "idempotencyKey");
CREATE INDEX "RegisterCashEvent_registerSessionId_occurredAt_idx" ON "RegisterCashEvent"("registerSessionId", "occurredAt");

-- CreateTable DocumentSequence
CREATE TABLE "DocumentSequence" (
  "id" SERIAL NOT NULL,
  "organizationId" INTEGER NOT NULL,
  "storeId" INTEGER NOT NULL,
  "docType" "DocumentSequenceType" NOT NULL,
  "seriesKey" TEXT NOT NULL,
  "prefix" TEXT NOT NULL,
  "padWidth" INTEGER NOT NULL DEFAULT 7,
  "nextSeq" BIGINT NOT NULL DEFAULT 1,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DocumentSequence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DocumentSequence_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "DocumentSequence_organizationId_storeId_fkey" FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "DocumentSequence_format_chk" CHECK (char_length("prefix") >= 2 AND "padWidth" BETWEEN 5 AND 10 AND char_length("prefix") + "padWidth" <= 16 AND "nextSeq" >= 1)
);
CREATE UNIQUE INDEX "DocumentSequence_organizationId_storeId_id_key" ON "DocumentSequence"("organizationId", "storeId", "id");
CREATE UNIQUE INDEX "DocumentSequence_storeId_docType_seriesKey_key" ON "DocumentSequence"("storeId", "docType", "seriesKey");

-- CreateTable Sale
CREATE TABLE "Sale" (
  "id" BIGSERIAL NOT NULL,
  "organizationId" INTEGER NOT NULL,
  "storeId" INTEGER NOT NULL,
  "registerId" INTEGER NOT NULL,
  "registerSessionId" INTEGER NOT NULL,
  "documentSequenceId" INTEGER NOT NULL,
  "documentNo" TEXT NOT NULL,
  "customerId" INTEGER,
  "cashierAdminId" INTEGER NOT NULL,
  "cashierNameSnapshot" TEXT NOT NULL,
  "sellerNameSnapshot" TEXT NOT NULL,
  "sellerGstinSnapshot" TEXT,
  "sellerAddressSnapshot" TEXT NOT NULL,
  "currencyCode" TEXT NOT NULL DEFAULT 'INR',
  "isTaxInclusive" BOOLEAN NOT NULL DEFAULT true,
  "status" "SaleStatus" NOT NULL DEFAULT 'COMPLETED',
  "subtotal" DECIMAL(12,2) NOT NULL,
  "itemDiscountTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "invoiceDiscount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "couponCode" TEXT,
  "taxTotal" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "roundOff" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "grandTotal" DECIMAL(12,2) NOT NULL,
  "paidTotal" DECIMAL(12,2) NOT NULL,
  "changeGiven" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "idempotencyKey" TEXT NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "businessDate" DATE NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Sale_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Sale_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Sale_organizationId_storeId_fkey" FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Sale_session_fkey" FOREIGN KEY ("organizationId", "storeId", "registerId", "registerSessionId") REFERENCES "RegisterSession"("organizationId", "storeId", "registerId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Sale_docSeq_fkey" FOREIGN KEY ("organizationId", "storeId", "documentSequenceId") REFERENCES "DocumentSequence"("organizationId", "storeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Sale_customer_fkey" FOREIGN KEY ("organizationId", "customerId") REFERENCES "Customer"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Sale_cashier_fkey" FOREIGN KEY ("organizationId", "cashierAdminId") REFERENCES "Admin"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "Sale_docNo_len_chk" CHECK (char_length("documentNo") BETWEEN 1 AND 16),
  CONSTRAINT "Sale_amounts_chk" CHECK ("subtotal" >= 0 AND "itemDiscountTotal" >= 0 AND "invoiceDiscount" >= 0 AND "taxTotal" >= 0 AND "grandTotal" >= 0 AND "paidTotal" = "grandTotal" AND "changeGiven" >= 0)
);
CREATE UNIQUE INDEX "Sale_organizationId_storeId_id_key" ON "Sale"("organizationId", "storeId", "id");
CREATE UNIQUE INDEX "Sale_storeId_documentNo_key" ON "Sale"("storeId", "documentNo");
CREATE UNIQUE INDEX "Sale_storeId_idempotencyKey_key" ON "Sale"("storeId", "idempotencyKey");
CREATE INDEX "Sale_storeId_businessDate_id_idx" ON "Sale"("storeId", "businessDate", "id");
CREATE INDEX "Sale_registerSessionId_id_idx" ON "Sale"("registerSessionId", "id");
CREATE INDEX "Sale_customerId_occurredAt_idx" ON "Sale"("customerId", "occurredAt");

-- CreateTable SaleItem
CREATE TABLE "SaleItem" (
  "id" BIGSERIAL NOT NULL,
  "organizationId" INTEGER NOT NULL,
  "storeId" INTEGER NOT NULL,
  "saleId" BIGINT NOT NULL,
  "productId" INTEGER NOT NULL,
  "skuSnapshot" TEXT NOT NULL,
  "nameSnapshot" TEXT NOT NULL,
  "hsnSnapshot" TEXT,
  "unitSnapshot" TEXT NOT NULL,
  "quantity" DECIMAL(12,3) NOT NULL,
  "returnedQty" DECIMAL(12,3) NOT NULL DEFAULT 0,
  "unitPrice" DECIMAL(12,2) NOT NULL,
  "taxRate" DECIMAL(5,2) NOT NULL,
  "discountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "taxAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "lineTotal" DECIMAL(12,2) NOT NULL,
  "allocatedRoundOff" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "refundedAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  CONSTRAINT "SaleItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SaleItem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SaleItem_organizationId_storeId_fkey" FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SaleItem_sale_fkey" FOREIGN KEY ("organizationId", "storeId", "saleId") REFERENCES "Sale"("organizationId", "storeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SaleItem_product_fkey" FOREIGN KEY ("organizationId", "productId") REFERENCES "Product"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SaleItem_qty_chk" CHECK ("quantity" > 0 AND "returnedQty" >= 0 AND "returnedQty" <= "quantity" AND "refundedAmount" >= 0)
);
CREATE UNIQUE INDEX "SaleItem_organizationId_storeId_saleId_productId_id_key" ON "SaleItem"("organizationId", "storeId", "saleId", "productId", "id");
CREATE INDEX "SaleItem_saleId_id_idx" ON "SaleItem"("saleId", "id");

-- CreateTable SaleItemBatchAllocation
CREATE TABLE "SaleItemBatchAllocation" (
  "id" BIGSERIAL NOT NULL,
  "organizationId" INTEGER NOT NULL,
  "storeId" INTEGER NOT NULL,
  "saleId" BIGINT NOT NULL,
  "saleItemId" BIGINT NOT NULL,
  "productId" INTEGER NOT NULL,
  "batchId" INTEGER,
  "stockMovementId" BIGINT NOT NULL,
  "allocatedQty" DECIMAL(12,3) NOT NULL,
  "returnedQty" DECIMAL(12,3) NOT NULL DEFAULT 0,
  "unitCost" DECIMAL(14,4) NOT NULL,
  CONSTRAINT "SaleItemBatchAllocation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SaleItemBatchAllocation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SaleItemBatchAllocation_sale_fkey" FOREIGN KEY ("organizationId", "storeId", "saleId") REFERENCES "Sale"("organizationId", "storeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SaleItemBatchAllocation_saleItem_fkey" FOREIGN KEY ("organizationId", "storeId", "saleId", "productId", "saleItemId") REFERENCES "SaleItem"("organizationId", "storeId", "saleId", "productId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SaleItemBatchAllocation_batch_fkey" FOREIGN KEY ("organizationId", "storeId", "productId", "batchId") REFERENCES "StockBatch"("organizationId", "storeId", "productId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SaleItemBatchAllocation_movement_fkey" FOREIGN KEY ("organizationId", "storeId", "productId", "stockMovementId") REFERENCES "StockMovement"("organizationId", "storeId", "productId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SaleItemBatchAllocation_qty_chk" CHECK ("allocatedQty" > 0 AND "returnedQty" >= 0 AND "returnedQty" <= "allocatedQty")
);
CREATE UNIQUE INDEX "SaleItemBatchAllocation_org_store_sale_prod_item_id_key" ON "SaleItemBatchAllocation"("organizationId", "storeId", "saleId", "productId", "saleItemId", "id");
CREATE INDEX "SaleItemBatchAllocation_saleItemId_id_idx" ON "SaleItemBatchAllocation"("saleItemId", "id");

-- CreateTable SalePayment
CREATE TABLE "SalePayment" (
  "id" BIGSERIAL NOT NULL,
  "organizationId" INTEGER NOT NULL,
  "storeId" INTEGER NOT NULL,
  "saleId" BIGINT NOT NULL,
  "method" "TenderMethod" NOT NULL,
  "status" "PaymentStatus" NOT NULL DEFAULT 'CAPTURED',
  "amount" DECIMAL(12,2) NOT NULL,
  "refundedAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "referenceNo" TEXT,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SalePayment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SalePayment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalePayment_organizationId_storeId_fkey" FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalePayment_sale_fkey" FOREIGN KEY ("organizationId", "storeId", "saleId") REFERENCES "Sale"("organizationId", "storeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalePayment_amt_chk" CHECK ("amount" > 0 AND "refundedAmount" >= 0 AND "refundedAmount" <= "amount")
);
CREATE UNIQUE INDEX "SalePayment_organizationId_storeId_saleId_id_key" ON "SalePayment"("organizationId", "storeId", "saleId", "id");
CREATE INDEX "SalePayment_saleId_id_idx" ON "SalePayment"("saleId", "id");

-- CreateTable SalesReturn
CREATE TABLE "SalesReturn" (
  "id" BIGSERIAL NOT NULL,
  "organizationId" INTEGER NOT NULL,
  "storeId" INTEGER NOT NULL,
  "registerId" INTEGER NOT NULL,
  "registerSessionId" INTEGER NOT NULL,
  "originalSaleId" BIGINT NOT NULL,
  "documentSequenceId" INTEGER NOT NULL,
  "documentNo" TEXT NOT NULL,
  "sellerNameSnapshot" TEXT NOT NULL,
  "sellerGstinSnapshot" TEXT,
  "sellerAddressSnapshot" TEXT NOT NULL,
  "currencyCode" TEXT NOT NULL DEFAULT 'INR',
  "isTaxInclusive" BOOLEAN NOT NULL DEFAULT true,
  "processedByAdminId" INTEGER NOT NULL,
  "status" "SalesReturnStatus" NOT NULL DEFAULT 'COMPLETED',
  "reason" TEXT NOT NULL,
  "totalRefundAmount" DECIMAL(12,2) NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "businessDate" DATE NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SalesReturn_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SalesReturn_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalesReturn_organizationId_storeId_fkey" FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalesReturn_session_fkey" FOREIGN KEY ("organizationId", "storeId", "registerId", "registerSessionId") REFERENCES "RegisterSession"("organizationId", "storeId", "registerId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalesReturn_origSale_fkey" FOREIGN KEY ("organizationId", "storeId", "originalSaleId") REFERENCES "Sale"("organizationId", "storeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalesReturn_docSeq_fkey" FOREIGN KEY ("organizationId", "storeId", "documentSequenceId") REFERENCES "DocumentSequence"("organizationId", "storeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalesReturn_processedBy_fkey" FOREIGN KEY ("organizationId", "processedByAdminId") REFERENCES "Admin"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalesReturn_docNo_len_chk" CHECK (char_length("documentNo") BETWEEN 1 AND 16),
  CONSTRAINT "SalesReturn_amt_chk" CHECK ("totalRefundAmount" > 0)
);
CREATE UNIQUE INDEX "SalesReturn_organizationId_storeId_originalSaleId_id_key" ON "SalesReturn"("organizationId", "storeId", "originalSaleId", "id");
CREATE UNIQUE INDEX "SalesReturn_storeId_documentNo_key" ON "SalesReturn"("storeId", "documentNo");
CREATE UNIQUE INDEX "SalesReturn_storeId_idempotencyKey_key" ON "SalesReturn"("storeId", "idempotencyKey");
CREATE INDEX "SalesReturn_originalSaleId_id_idx" ON "SalesReturn"("originalSaleId", "id");
CREATE INDEX "SalesReturn_storeId_businessDate_id_idx" ON "SalesReturn"("storeId", "businessDate", "id");

-- CreateTable SalesReturnItem
CREATE TABLE "SalesReturnItem" (
  "id" BIGSERIAL NOT NULL,
  "organizationId" INTEGER NOT NULL,
  "storeId" INTEGER NOT NULL,
  "salesReturnId" BIGINT NOT NULL,
  "originalSaleId" BIGINT NOT NULL,
  "originalSaleItemId" BIGINT NOT NULL,
  "originalAllocationId" BIGINT NOT NULL,
  "productId" INTEGER NOT NULL,
  "disposition" "ReturnDisposition" NOT NULL,
  "batchId" INTEGER,
  "stockMovementId" BIGINT,
  "quantity" DECIMAL(12,3) NOT NULL,
  "refundAmount" DECIMAL(12,2) NOT NULL,
  CONSTRAINT "SalesReturnItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SalesReturnItem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalesReturnItem_organizationId_storeId_fkey" FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalesReturnItem_salesReturn_fkey" FOREIGN KEY ("organizationId", "storeId", "originalSaleId", "salesReturnId") REFERENCES "SalesReturn"("organizationId", "storeId", "originalSaleId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalesReturnItem_orig_item_fkey" FOREIGN KEY ("organizationId", "storeId", "originalSaleId", "productId", "originalSaleItemId") REFERENCES "SaleItem"("organizationId", "storeId", "saleId", "productId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalesReturnItem_orig_alloc_fkey" FOREIGN KEY ("organizationId", "storeId", "originalSaleId", "productId", "originalSaleItemId", "originalAllocationId") REFERENCES "SaleItemBatchAllocation"("organizationId", "storeId", "saleId", "productId", "saleItemId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalesReturnItem_product_fkey" FOREIGN KEY ("organizationId", "productId") REFERENCES "Product"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalesReturnItem_batch_fkey" FOREIGN KEY ("organizationId", "storeId", "productId", "batchId") REFERENCES "StockBatch"("organizationId", "storeId", "productId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalesReturnItem_movement_fkey" FOREIGN KEY ("organizationId", "storeId", "productId", "stockMovementId") REFERENCES "StockMovement"("organizationId", "storeId", "productId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SalesReturnItem_qty_chk" CHECK ("quantity" > 0 AND "refundAmount" >= 0)
);
CREATE INDEX "SalesReturnItem_salesReturnId_id_idx" ON "SalesReturnItem"("salesReturnId", "id");

-- CreateTable ReturnPayment
CREATE TABLE "ReturnPayment" (
  "id" BIGSERIAL NOT NULL,
  "organizationId" INTEGER NOT NULL,
  "storeId" INTEGER NOT NULL,
  "salesReturnId" BIGINT NOT NULL,
  "originalSaleId" BIGINT NOT NULL,
  "originalSalePaymentId" BIGINT NOT NULL,
  "registerSessionId" INTEGER NOT NULL,
  "method" "TenderMethod" NOT NULL,
  "amount" DECIMAL(12,2) NOT NULL,
  "referenceNo" TEXT,
  "refundedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReturnPayment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReturnPayment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ReturnPayment_organizationId_storeId_fkey" FOREIGN KEY ("organizationId", "storeId") REFERENCES "Store"("organizationId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ReturnPayment_salesReturn_fkey" FOREIGN KEY ("organizationId", "storeId", "originalSaleId", "salesReturnId") REFERENCES "SalesReturn"("organizationId", "storeId", "originalSaleId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ReturnPayment_origPayment_fkey" FOREIGN KEY ("organizationId", "storeId", "originalSaleId", "originalSalePaymentId") REFERENCES "SalePayment"("organizationId", "storeId", "saleId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ReturnPayment_session_fkey" FOREIGN KEY ("organizationId", "storeId", "registerSessionId") REFERENCES "RegisterSession"("organizationId", "storeId", "id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ReturnPayment_amt_chk" CHECK ("amount" > 0)
);
CREATE INDEX "ReturnPayment_salesReturnId_id_idx" ON "ReturnPayment"("salesReturnId", "id");
