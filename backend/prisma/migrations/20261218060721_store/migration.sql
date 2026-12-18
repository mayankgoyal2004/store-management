-- DropIndex
DROP INDEX "Register_storeId_registerKind_isActive_idx";

-- RenameForeignKey
ALTER TABLE "RegisterCashEvent" RENAME CONSTRAINT "RegisterCashEvent_actor_fkey" TO "RegisterCashEvent_organizationId_actorAdminId_fkey";

-- RenameForeignKey
ALTER TABLE "RegisterCashEvent" RENAME CONSTRAINT "RegisterCashEvent_session_fkey" TO "RegisterCashEvent_organizationId_storeId_registerSessionId_fkey";

-- RenameForeignKey
ALTER TABLE "RegisterSession" RENAME CONSTRAINT "RegisterSession_closedBy_fkey" TO "RegisterSession_organizationId_closedByAdminId_fkey";

-- RenameForeignKey
ALTER TABLE "RegisterSession" RENAME CONSTRAINT "RegisterSession_openedBy_fkey" TO "RegisterSession_organizationId_openedByAdminId_fkey";

-- RenameForeignKey
ALTER TABLE "RegisterSession" RENAME CONSTRAINT "RegisterSession_org_store_register_fkey" TO "RegisterSession_organizationId_storeId_registerId_fkey";

-- RenameForeignKey
ALTER TABLE "ReturnPayment" RENAME CONSTRAINT "ReturnPayment_origPayment_fkey" TO "ReturnPayment_organizationId_storeId_originalSaleId_origin_fkey";

-- RenameForeignKey
ALTER TABLE "ReturnPayment" RENAME CONSTRAINT "ReturnPayment_salesReturn_fkey" TO "ReturnPayment_organizationId_storeId_originalSaleId_salesR_fkey";

-- RenameForeignKey
ALTER TABLE "ReturnPayment" RENAME CONSTRAINT "ReturnPayment_session_fkey" TO "ReturnPayment_organizationId_storeId_registerSessionId_fkey";

-- RenameForeignKey
ALTER TABLE "Sale" RENAME CONSTRAINT "Sale_cashier_fkey" TO "Sale_organizationId_cashierAdminId_fkey";

-- RenameForeignKey
ALTER TABLE "Sale" RENAME CONSTRAINT "Sale_customer_fkey" TO "Sale_organizationId_customerId_fkey";

-- RenameForeignKey
ALTER TABLE "Sale" RENAME CONSTRAINT "Sale_docSeq_fkey" TO "Sale_organizationId_storeId_documentSequenceId_fkey";

-- RenameForeignKey
ALTER TABLE "Sale" RENAME CONSTRAINT "Sale_session_fkey" TO "Sale_organizationId_storeId_registerId_registerSessionId_fkey";

-- RenameForeignKey
ALTER TABLE "SaleItem" RENAME CONSTRAINT "SaleItem_product_fkey" TO "SaleItem_organizationId_productId_fkey";

-- RenameForeignKey
ALTER TABLE "SaleItem" RENAME CONSTRAINT "SaleItem_sale_fkey" TO "SaleItem_organizationId_storeId_saleId_fkey";

-- RenameForeignKey
ALTER TABLE "SaleItemBatchAllocation" RENAME CONSTRAINT "SaleItemBatchAllocation_batch_fkey" TO "SaleItemBatchAllocation_organizationId_storeId_productId_b_fkey";

-- RenameForeignKey
ALTER TABLE "SaleItemBatchAllocation" RENAME CONSTRAINT "SaleItemBatchAllocation_movement_fkey" TO "SaleItemBatchAllocation_organizationId_storeId_productId_s_fkey";

-- RenameForeignKey
ALTER TABLE "SaleItemBatchAllocation" RENAME CONSTRAINT "SaleItemBatchAllocation_saleItem_fkey" TO "SaleItemBatchAllocation_organizationId_storeId_saleId_prod_fkey";

-- RenameForeignKey
ALTER TABLE "SaleItemBatchAllocation" RENAME CONSTRAINT "SaleItemBatchAllocation_sale_fkey" TO "SaleItemBatchAllocation_organizationId_storeId_saleId_fkey";

-- RenameForeignKey
ALTER TABLE "SalePayment" RENAME CONSTRAINT "SalePayment_sale_fkey" TO "SalePayment_organizationId_storeId_saleId_fkey";

-- RenameForeignKey
ALTER TABLE "SalesReturn" RENAME CONSTRAINT "SalesReturn_docSeq_fkey" TO "SalesReturn_organizationId_storeId_documentSequenceId_fkey";

-- RenameForeignKey
ALTER TABLE "SalesReturn" RENAME CONSTRAINT "SalesReturn_origSale_fkey" TO "SalesReturn_organizationId_storeId_originalSaleId_fkey";

-- RenameForeignKey
ALTER TABLE "SalesReturn" RENAME CONSTRAINT "SalesReturn_processedBy_fkey" TO "SalesReturn_organizationId_processedByAdminId_fkey";

-- RenameForeignKey
ALTER TABLE "SalesReturn" RENAME CONSTRAINT "SalesReturn_session_fkey" TO "SalesReturn_organizationId_storeId_registerId_registerSess_fkey";

-- RenameForeignKey
ALTER TABLE "SalesReturnItem" RENAME CONSTRAINT "SalesReturnItem_batch_fkey" TO "SalesReturnItem_organizationId_storeId_productId_batchId_fkey";

-- RenameForeignKey
ALTER TABLE "SalesReturnItem" RENAME CONSTRAINT "SalesReturnItem_movement_fkey" TO "SalesReturnItem_organizationId_storeId_productId_stockMove_fkey";

-- RenameForeignKey
ALTER TABLE "SalesReturnItem" RENAME CONSTRAINT "SalesReturnItem_product_fkey" TO "SalesReturnItem_organizationId_productId_fkey";

-- RenameForeignKey
ALTER TABLE "SalesReturnItem" RENAME CONSTRAINT "SalesReturnItem_salesReturn_fkey" TO "SalesReturnItem_organizationId_storeId_originalSaleId_sale_fkey";

-- RenameIndex
ALTER INDEX "SaleItemBatchAllocation_org_store_sale_prod_item_id_key" RENAME TO "SaleItemBatchAllocation_organizationId_storeId_saleId_produ_key";
