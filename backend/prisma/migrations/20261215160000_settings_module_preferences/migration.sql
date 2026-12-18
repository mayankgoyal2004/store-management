-- Settings module: invoice sequence, receipt header, barcode prefix, printer copies, expiry alerts
ALTER TABLE "Organization"
  ADD COLUMN IF NOT EXISTS "nextInvoiceNumber" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "receiptHeader" TEXT,
  ADD COLUMN IF NOT EXISTS "barcodePrefix" TEXT,
  ADD COLUMN IF NOT EXISTS "printCopies" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "expiryAlertEnabled" BOOLEAN NOT NULL DEFAULT true;

UPDATE "Organization"
SET "receiptHeader" = COALESCE("receiptHeader", "name")
WHERE "receiptHeader" IS NULL;
