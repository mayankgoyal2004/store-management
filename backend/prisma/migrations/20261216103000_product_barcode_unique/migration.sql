-- Enforce org-scoped unique barcodes (PostgreSQL allows multiple NULLs under UNIQUE).
CREATE UNIQUE INDEX "Product_organizationId_barcode_key" ON "Product"("organizationId", "barcode");
