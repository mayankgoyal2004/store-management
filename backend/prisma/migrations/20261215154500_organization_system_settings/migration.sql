-- Organization branding + POS / GST system settings
ALTER TABLE "Organization"
  ADD COLUMN IF NOT EXISTS "brandName" TEXT,
  ADD COLUMN IF NOT EXISTS "brandLogoUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "defaultGstRate" DECIMAL(5, 2) NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS "invoicePrefix" TEXT NOT NULL DEFAULT 'FM-INV',
  ADD COLUMN IF NOT EXISTS "receiptFooter" TEXT,
  ADD COLUMN IF NOT EXISTS "barcodeFormat" TEXT NOT NULL DEFAULT 'EAN-13',
  ADD COLUMN IF NOT EXISTS "printerWidth" TEXT NOT NULL DEFAULT '80mm',
  ADD COLUMN IF NOT EXISTS "autoPrintReceipt" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "lowStockAlertEnabled" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "expiryWarningDays" INTEGER NOT NULL DEFAULT 30;

UPDATE "Organization"
SET
  "brandName" = COALESCE("brandName", "name"),
  "receiptFooter" = COALESCE(
    "receiptFooter",
    'Thank you for shopping at FreshMart! Exchange within 7 days with bill.'
  )
WHERE "brandName" IS NULL OR "receiptFooter" IS NULL;
