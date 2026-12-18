import { FastifyInstance } from "fastify";
import type { PrismaClient } from "../../../../generated/prisma/client.js";
import {
  bulkArchiveProductsSchema,
  bulkDeleteProductsSchema,
  bulkImportProductsSchema,
  createProductSchema,
  updateProductSchema,
} from "../../../schemas/admin/products/products.schema.js";
import { isUniqueViolation, parsePositiveIntId, recordAudit } from "../../../utils/audit.js";
import { InventoryHttpError } from "../../../services/inventory/idempotency.js";
import { postOpeningStock } from "../../../services/inventory/stockService.js";
import { allocateNextProductSku } from "../../../utils/productSku.js";
import { serializeProduct } from "./read.js";

type ProductDeleteTx = Pick<
  PrismaClient,
  | "salesReturnItem"
  | "saleItemBatchAllocation"
  | "saleItem"
  | "cafeMenuItem"
  | "offer"
  | "stockMovement"
  | "stockBatch"
  | "stockBalance"
  | "storeProduct"
  | "product"
>;

/**
 * Hard-delete a catalog SKU and every dependent row (sales lines, returns,
 * cafe menu, offers, inventory). FK-safe order.
 */
async function purgeProductCompletely(
  tx: ProductDeleteTx,
  organizationId: number,
  productId: number
) {
  // POS / returns that pin the product (must go before inventory + sale lines).
  await tx.salesReturnItem.deleteMany({ where: { organizationId, productId } });
  await tx.saleItemBatchAllocation.deleteMany({ where: { organizationId, productId } });
  await tx.saleItem.deleteMany({ where: { organizationId, productId } });

  // Cafe menu listing (prices/variants/addons cascade from CafeMenuItem).
  // Detach any leftover sale lines that still point at the menu item.
  const menuItems = await tx.cafeMenuItem.findMany({
    where: { organizationId, productId },
    select: { id: true, storeId: true },
  });
  for (const mi of menuItems) {
    await tx.saleItem.updateMany({
      where: { organizationId, storeId: mi.storeId, menuItemId: mi.id },
      data: { menuItemId: null },
    });
  }
  await tx.cafeMenuItem.deleteMany({ where: { organizationId, productId } });

  // Offers that target this SKU — clear the link (offer may still apply by category/all).
  await tx.offer.updateMany({
    where: { organizationId, productId },
    data: { productId: null },
  });

  // Inventory ledger (movements → batches → balances).
  await tx.stockMovement.deleteMany({ where: { organizationId, productId } });
  await tx.stockBatch.deleteMany({ where: { organizationId, productId } });
  await tx.stockBalance.deleteMany({ where: { organizationId, productId } });
  await tx.storeProduct.deleteMany({ where: { organizationId, productId } });
  await tx.product.delete({ where: { id: productId } });
}

function resolveTrackingFlags(input: {
  trackBatches: boolean;
  requiresExpiry: boolean;
  batchNumber?: string | null;
  expiryDate?: string | null;
}) {
  // Opening stock without a batch number must stay unbatched — otherwise postOpeningStock rejects.
  const hasBatchMeta = Boolean(input.batchNumber) || Boolean(input.expiryDate);
  const trackBatches = input.trackBatches || hasBatchMeta;
  const requiresExpiry = input.requiresExpiry || Boolean(input.expiryDate);
  return { trackBatches, requiresExpiry };
}

function openingStockErrorMessage(body: Record<string, unknown> | undefined): string {
  if (!body) return "Opening stock failed";
  if (typeof body.message === "string" && body.message.trim()) return body.message;
  if (typeof body.code === "string" && body.code.trim()) return body.code;
  return "Opening stock failed";
}

export async function productCreateRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("PRODUCT", "CREATE")],
      schema: { tags: ["Catalog"], summary: "Create a catalog product" },
    },
    async (request, reply) => {
      try {
        const parsed = createProductSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid product payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const input = parsed.data;
        const storeId = input.storeId;

        if (!auth.hasPermission("PRODUCT", "CREATE", storeId)) {
          return reply.status(403).send({ success: false, message: "Outlet access denied" });
        }
        const store = await fastify.prisma.store.findFirst({
          where: {
            id: storeId,
            organizationId: auth.organizationId,
            archivedAt: null,
          },
          select: { id: true },
        });
        if (!store) {
          return reply.status(400).send({ success: false, message: "Outlet not found" });
        }

        const [cat, brand] = await Promise.all([
          fastify.prisma.category.findFirst({
            where: { id: input.categoryId, organizationId: auth.organizationId },
          }),
          fastify.prisma.brand.findFirst({
            where: { id: input.brandId, organizationId: auth.organizationId },
          }),
        ]);

        if (!cat || !brand) {
          return reply.status(400).send({
            success: false,
            message: "Category or brand not found in this organization",
          });
        }

        const tracking = resolveTrackingFlags(input);
        const created = await fastify.prisma.$transaction(async (tx) => {
          const resolvedSku =
            input.sku || (await allocateNextProductSku(tx, auth.organizationId, cat.slug));
          const resolvedTaxRate = input.taxRate ?? 0;
          const product = await tx.product.create({
            data: {
              organizationId: auth.organizationId,
              categoryId: input.categoryId,
              brandId: input.brandId,
              sku: resolvedSku,
              barcode: input.barcode ?? null,
              hsnCode: input.hsnCode ?? null,
              name: input.name,
              variant: input.variant ?? null,
              catalogKind: input.catalogKind,
              unitQuantity: input.unitQuantity != null ? input.unitQuantity.toFixed(3) : null,
              isVeg: input.isVeg,
              baseUnit: input.baseUnit,
              isWeightBased: input.isWeightBased,
              trackBatches: tracking.trackBatches,
              requiresExpiry: tracking.requiresExpiry,
              purchasePrice: input.purchasePrice.toFixed(2),
              sellingPrice: input.sellingPrice.toFixed(2),
              mrp: input.mrp != null ? input.mrp.toFixed(2) : null,
              taxRate: resolvedTaxRate.toFixed(2),
              minStockLevel: input.minStockLevel.toFixed(3),
              imageUrl: input.imageUrl ?? null,
            },
            include: { category: { select: { name: true } }, brand: { select: { name: true } } },
          });

          const storeLink = await tx.storeProduct.create({
            data: {
              organizationId: auth.organizationId,
              storeId,
              productId: product.id,
              isAvailable: true,
              sellingPriceOverride:
                input.sellingPriceOverride != null ? input.sellingPriceOverride.toFixed(2) : null,
            },
            select: {
              storeId: true,
              isAvailable: true,
              sellingPriceOverride: true,
              minStockLevelOverride: true,
            },
          });

          await recordAudit(tx, request, {
            storeId,
            resource: "PRODUCT",
            action: "CREATE",
            entityType: "Product",
            entityId: product.id,
            summary: `Created product ${product.sku} (${product.name}) at outlet ${storeId}`,
          });

          return { ...product, storeProducts: [storeLink] };
        });

        let stockOpening: { posted: boolean; message?: string } = { posted: false };
        if (input.openingQty != null && input.openingQty > 0) {
          // Tracked products require a batch number for opening — fail clearly instead of silent 0 stock.
          if (tracking.trackBatches && !input.batchNumber) {
            stockOpening = {
              posted: false,
              message:
                "Product created, but current stock was not posted: batch number is required when Track Batches is enabled",
            };
          } else {
            try {
              const stockResult = await postOpeningStock(fastify.prisma, request, {
                organizationId: auth.organizationId,
                storeId,
                actorAdminId: auth.adminId,
                actorName: auth.name,
                idempotencyKey: `product-create-opening-${storeId}-${created.id}-${request.id}`,
                reason: "Opening stock from product create",
                referenceNo: created.sku,
                lines: [
                  {
                    productId: created.id,
                    quantity: input.openingQty,
                    unitCost: input.purchasePrice,
                    batchNumber: input.batchNumber ?? null,
                    expiryDate: input.expiryDate ?? null,
                  },
                ],
              });
              if (stockResult.statusCode >= 400) {
                const msg = openingStockErrorMessage(stockResult.body);
                fastify.adminLogger.error(
                  `Product create opening stock rejected: ${msg}`,
                  { requestId: request.id }
                );
                stockOpening = { posted: false, message: `Product created, but current stock was not posted: ${msg}` };
              } else {
                stockOpening = { posted: true };
              }
            } catch (stockErr: any) {
              const msg =
                stockErr instanceof InventoryHttpError
                  ? stockErr.message
                  : stockErr?.message || "Opening stock failed";
              fastify.adminLogger.error(`Product create opening stock failed: ${msg}`, {
                requestId: request.id,
              });
              stockOpening = {
                posted: false,
                message: `Product created, but current stock was not posted: ${msg}`,
              };
            }
          }
        }

        return reply.status(201).send({
          success: true,
          message: stockOpening.posted
            ? "Product created, linked to outlet, and opening stock posted"
            : "Product created and linked to outlet",
          data: serializeProduct(created),
          stockOpening,
        });
      } catch (error: any) {
        if (isUniqueViolation(error)) {
          return reply.status(409).send({
            success: false,
            message: "SKU or barcode already exists in this organization",
          });
        }
        fastify.adminLogger.error(`POST /admin/products/create failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while creating product." });
      }
    }
  );
}

export async function productUpdateRoutes(fastify: FastifyInstance) {
  fastify.patch(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("PRODUCT", "UPDATE")],
      schema: { tags: ["Catalog"], summary: "Update a catalog product" },
    },
    async (request, reply) => {
      try {
        const id = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!id) return reply.status(400).send({ success: false, message: "Invalid product ID" });

        const bodyParsed = updateProductSchema.safeParse(request.body);
        if (!bodyParsed.success || Object.keys(bodyParsed.data).length === 0) {
          return reply.status(400).send({ success: false, message: "Invalid or empty product update payload" });
        }

        const auth = request.auth!;
        const existing = await fastify.prisma.product.findFirst({
          where: { id, organizationId: auth.organizationId },
        });
        if (!existing) return reply.status(404).send({ success: false, message: "Product not found" });

        const patch = bodyParsed.data;
        if (patch.categoryId) {
          const cat = await fastify.prisma.category.findFirst({
            where: { id: patch.categoryId, organizationId: auth.organizationId },
          });
          if (!cat) return reply.status(400).send({ success: false, message: "Category not found in organization" });
        }
        if (patch.brandId) {
          const brand = await fastify.prisma.brand.findFirst({
            where: { id: patch.brandId, organizationId: auth.organizationId },
          });
          if (!brand) return reply.status(400).send({ success: false, message: "Brand not found in organization" });
        }

        const nextTrackBatches = patch.trackBatches ?? existing.trackBatches;
        const nextRequiresExpiry = patch.requiresExpiry ?? existing.requiresExpiry;
        if (nextRequiresExpiry && !nextTrackBatches) {
          return reply.status(400).send({
            success: false,
            message: "requiresExpiry cannot be enabled without trackBatches",
          });
        }

        const trackingChanged =
          (patch.trackBatches !== undefined && patch.trackBatches !== existing.trackBatches) ||
          (patch.requiresExpiry !== undefined && patch.requiresExpiry !== existing.requiresExpiry) ||
          (patch.baseUnit !== undefined && patch.baseUnit !== existing.baseUnit) ||
          (patch.isWeightBased !== undefined && patch.isWeightBased !== existing.isWeightBased);

        const updated = await fastify.prisma.$transaction(async (tx) => {
          if (trackingChanged) {
            await tx.$executeRaw`
              SELECT "id" FROM "Product" WHERE "id" = ${existing.id} FOR UPDATE
            `;
            const [hasMovement, hasBatch] = await Promise.all([
              tx.stockMovement.findFirst({
                where: { organizationId: auth.organizationId, productId: existing.id },
                select: { id: true },
              }),
              tx.stockBatch.findFirst({
                where: {
                  organizationId: auth.organizationId,
                  productId: existing.id,
                  remainingQty: { gt: 0 },
                },
                select: { id: true },
              }),
            ]);
            if (hasMovement || hasBatch) {
              throw new InventoryHttpError(
                409,
                "PRODUCT_TRACKING_MODE_LOCKED",
                "Cannot change batch tracking, expiry policy, or unit mode after stock movements exist"
              );
            }
          }

          const product = await tx.product.update({
            where: { id: existing.id },
            data: {
              ...(patch.categoryId !== undefined ? { categoryId: patch.categoryId } : {}),
              ...(patch.brandId !== undefined ? { brandId: patch.brandId } : {}),
              ...(patch.sku !== undefined ? { sku: patch.sku } : {}),
              ...(patch.barcode !== undefined ? { barcode: patch.barcode } : {}),
              ...(patch.hsnCode !== undefined ? { hsnCode: patch.hsnCode } : {}),
              ...(patch.name !== undefined ? { name: patch.name } : {}),
              ...(patch.variant !== undefined ? { variant: patch.variant } : {}),
              ...(patch.catalogKind !== undefined ? { catalogKind: patch.catalogKind } : {}),
              ...(patch.unitQuantity !== undefined
                ? {
                    unitQuantity:
                      patch.unitQuantity != null ? patch.unitQuantity.toFixed(3) : null,
                  }
                : {}),
              ...(patch.isVeg !== undefined ? { isVeg: patch.isVeg } : {}),
              ...(patch.baseUnit !== undefined ? { baseUnit: patch.baseUnit } : {}),
              ...(patch.isWeightBased !== undefined ? { isWeightBased: patch.isWeightBased } : {}),
              ...(patch.trackBatches !== undefined ? { trackBatches: patch.trackBatches } : {}),
              ...(patch.requiresExpiry !== undefined ? { requiresExpiry: patch.requiresExpiry } : {}),
              ...(patch.purchasePrice !== undefined ? { purchasePrice: patch.purchasePrice.toFixed(2) } : {}),
              ...(patch.sellingPrice !== undefined ? { sellingPrice: patch.sellingPrice.toFixed(2) } : {}),
              ...(patch.mrp !== undefined ? { mrp: patch.mrp !== null ? patch.mrp.toFixed(2) : null } : {}),
              ...(patch.taxRate !== undefined ? { taxRate: patch.taxRate.toFixed(2) } : {}),
              ...(patch.minStockLevel !== undefined ? { minStockLevel: patch.minStockLevel.toFixed(3) } : {}),
              ...(patch.imageUrl !== undefined ? { imageUrl: patch.imageUrl } : {}),
            },
            include: { category: { select: { name: true } }, brand: { select: { name: true } } },
          });

          await recordAudit(tx, request, {
            resource: "PRODUCT",
            action: "UPDATE",
            entityType: "Product",
            entityId: product.id,
            summary: `Updated product ${product.sku}`,
            changes: { updatedFields: Object.keys(patch) },
          });

          return product;
        });

        return reply.send({ success: true, message: "Product updated", data: serializeProduct(updated) });
      } catch (error: any) {
        if (error instanceof InventoryHttpError) {
          return reply.status(error.statusCode).send({
            success: false,
            code: error.code,
            message: error.message,
          });
        }
        if (isUniqueViolation(error)) {
          return reply.status(409).send({
            success: false,
            message: "SKU or barcode already exists in this organization",
          });
        }
        fastify.adminLogger.error(`PATCH /admin/products/update/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while updating product." });
      }
    }
  );
}

export async function productArchiveRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/bulk",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("PRODUCT", "ARCHIVE")],
      schema: { tags: ["Catalog"], summary: "Bulk archive products" },
    },
    async (request, reply) => {
      const parsed = bulkArchiveProductsSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          success: false,
          message: "Invalid bulk archive payload",
          errors: parsed.error.flatten().fieldErrors,
        });
      }

      const auth = request.auth!;
      const ids = [...new Set(parsed.data.ids)];
      const existing = await fastify.prisma.product.findMany({
        where: { organizationId: auth.organizationId, id: { in: ids } },
        select: { id: true, sku: true, isActive: true, archivedAt: true },
      });
      if (existing.length !== ids.length) {
        return reply.status(404).send({
          success: false,
          message: "One or more products were not found in this organization",
        });
      }

      const toArchive = existing.filter((p) => p.isActive);
      const archivedCount = await fastify.prisma.$transaction(async (tx) => {
        let count = 0;
        for (const row of toArchive) {
          await tx.product.update({
            where: { id: row.id },
            data: { isActive: false, archivedAt: row.archivedAt ?? new Date() },
          });
          await recordAudit(tx, request, {
            resource: "PRODUCT",
            action: "ARCHIVE",
            entityType: "Product",
            entityId: row.id,
            summary: `Archived product ${row.sku}`,
          });
          count += 1;
        }
        return count;
      });

      return reply.send({
        success: true,
        message: `Archived ${archivedCount} product(s)`,
        data: { archived: archivedCount, skipped: existing.length - archivedCount },
      });
    }
  );

  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("PRODUCT", "ARCHIVE")],
      schema: { tags: ["Catalog"], summary: "Archive product" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid product ID" });
      const existing = await fastify.prisma.product.findFirst({
        where: { id, organizationId: request.auth!.organizationId },
        include: { category: { select: { name: true } }, brand: { select: { name: true } } },
      });
      if (!existing) return reply.status(404).send({ success: false, message: "Product not found" });
      if (!existing.isActive) {
        return reply.send({
          success: true,
          message: "Product already archived",
          data: serializeProduct(existing),
        });
      }

      const archived = await fastify.prisma.$transaction(async (tx) => {
        const product = await tx.product.update({
          where: { id: existing.id },
          data: { isActive: false, archivedAt: existing.archivedAt ?? new Date() },
          include: { category: { select: { name: true } }, brand: { select: { name: true } } },
        });
        await recordAudit(tx, request, {
          resource: "PRODUCT",
          action: "ARCHIVE",
          entityType: "Product",
          entityId: product.id,
          summary: `Archived product ${product.sku}`,
        });
        return product;
      });
      return reply.send({ success: true, message: "Product archived", data: serializeProduct(archived) });
    }
  );
}

export async function productImportRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("PRODUCT", "CREATE")],
      schema: { tags: ["Catalog"], summary: "Bulk import catalog products" },
    },
    async (request, reply) => {
      const parsed = bulkImportProductsSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          success: false,
          message: "Invalid product import payload",
          errors: parsed.error.flatten().fieldErrors,
        });
      }

      const auth = request.auth!;
      const items = parsed.data.items;
      const storeId = parsed.data.storeId;

      if (!auth.hasPermission("PRODUCT", "CREATE", storeId)) {
        return reply.status(403).send({ success: false, message: "Outlet access denied" });
      }
      const store = await fastify.prisma.store.findFirst({
        where: { id: storeId, organizationId: auth.organizationId, archivedAt: null },
        select: { id: true },
      });
      if (!store) {
        return reply.status(400).send({ success: false, message: "Outlet not found" });
      }

      const categoryIds = [...new Set(items.map((i) => i.categoryId))];
      const brandIds = [...new Set(items.map((i) => i.brandId))];
      const [categories, brands] = await Promise.all([
        fastify.prisma.category.findMany({
          where: { organizationId: auth.organizationId, id: { in: categoryIds } },
          select: { id: true, slug: true, defaultGstRate: true },
        }),
        fastify.prisma.brand.findMany({
          where: { organizationId: auth.organizationId, id: { in: brandIds } },
          select: { id: true },
        }),
      ]);
      const catMap = new Map(categories.map((c) => [c.id, c]));
      const brandSet = new Set(brands.map((b) => b.id));

      let imported = 0;
      let skipped = 0;
      const errors: { row: number; sku: string; message: string }[] = [];

      for (let i = 0; i < items.length; i++) {
        const input = items[i];
        const cat = catMap.get(input.categoryId);
        if (!cat || !brandSet.has(input.brandId)) {
          skipped += 1;
          errors.push({
            row: i + 1,
            sku: input.sku ?? "(auto)",
            message: "Category or brand not found in this organization",
          });
          continue;
        }
        if (input.requiresExpiry && !input.trackBatches) {
          skipped += 1;
          errors.push({
            row: i + 1,
            sku: input.sku ?? "(auto)",
            message: "requiresExpiry cannot be enabled without trackBatches",
          });
          continue;
        }

        try {
          const tracking = resolveTrackingFlags(input);
          const product = await fastify.prisma.$transaction(async (tx) => {
            const resolvedSku =
              input.sku || (await allocateNextProductSku(tx, auth.organizationId, cat.slug));
            const resolvedTaxRate = input.taxRate ?? 0;
            const created = await tx.product.create({
              data: {
                organizationId: auth.organizationId,
                categoryId: input.categoryId,
                brandId: input.brandId,
                sku: resolvedSku,
                barcode: input.barcode ?? null,
                hsnCode: input.hsnCode ?? null,
                name: input.name,
                variant: input.variant ?? null,
                catalogKind: input.catalogKind,
                unitQuantity: input.unitQuantity != null ? input.unitQuantity.toFixed(3) : null,
                isVeg: input.isVeg,
                baseUnit: input.baseUnit,
                isWeightBased: input.isWeightBased,
                trackBatches: tracking.trackBatches,
                requiresExpiry: tracking.requiresExpiry,
                purchasePrice: input.purchasePrice.toFixed(2),
                sellingPrice: input.sellingPrice.toFixed(2),
                mrp: input.mrp != null ? input.mrp.toFixed(2) : null,
                taxRate: resolvedTaxRate.toFixed(2),
                minStockLevel: input.minStockLevel.toFixed(3),
                imageUrl: input.imageUrl ?? null,
              },
            });
            await tx.storeProduct.create({
              data: {
                organizationId: auth.organizationId,
                storeId,
                productId: created.id,
                isAvailable: true,
                sellingPriceOverride:
                  input.sellingPriceOverride != null
                    ? input.sellingPriceOverride.toFixed(2)
                    : null,
              },
            });
            await recordAudit(tx, request, {
              storeId,
              resource: "PRODUCT",
              action: "CREATE",
              entityType: "Product",
              entityId: created.id,
              summary: `Imported product ${created.sku} (${created.name}) at outlet ${storeId}`,
            });
            return created;
          });

          if (input.openingQty != null && input.openingQty > 0) {
            if (tracking.trackBatches && !input.batchNumber) {
              errors.push({
                row: i + 1,
                sku: product.sku,
                message:
                  "Product imported; stock skipped: batch number required when Track Batches is enabled",
              });
            } else {
              try {
                const stockResult = await postOpeningStock(fastify.prisma, request, {
                  organizationId: auth.organizationId,
                  storeId,
                  actorAdminId: auth.adminId,
                  actorName: auth.name,
                  idempotencyKey: `product-import-opening-${storeId}-${product.id}-${request.id}`,
                  reason: "Opening stock from product import",
                  referenceNo: product.sku,
                  lines: [
                    {
                      productId: product.id,
                      quantity: input.openingQty,
                      unitCost: input.purchasePrice,
                      batchNumber: input.batchNumber ?? null,
                      expiryDate: input.expiryDate ?? null,
                    },
                  ],
                });
                if (stockResult.statusCode >= 400) {
                  const msg = openingStockErrorMessage(stockResult.body);
                  errors.push({
                    row: i + 1,
                    sku: product.sku,
                    message: `Product imported; stock skipped: ${msg}`,
                  });
                }
              } catch (stockErr: any) {
                errors.push({
                  row: i + 1,
                  sku: product.sku,
                  message:
                    stockErr instanceof InventoryHttpError
                      ? `Product imported; stock skipped: ${stockErr.message}`
                      : "Product imported; opening stock failed",
                });
              }
            }
          }

          imported += 1;
        } catch (error) {
          skipped += 1;
          errors.push({
            row: i + 1,
            sku: input.sku ?? "(auto)",
            message: isUniqueViolation(error)
              ? "SKU or barcode already exists"
              : "Failed to import row",
          });
        }
      }

      return reply.status(imported > 0 ? 201 : 400).send({
        success: imported > 0,
        message: `Imported ${imported} product(s), skipped ${skipped}`,
        data: { imported, skipped, errors: errors.slice(0, 25) },
      });
    }
  );
}

export async function productRestoreRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("PRODUCT", "ARCHIVE")],
      schema: { tags: ["Catalog"], summary: "Restore archived product" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid product ID" });
      const existing = await fastify.prisma.product.findFirst({
        where: { id, organizationId: request.auth!.organizationId },
        include: { category: { select: { name: true } }, brand: { select: { name: true } } },
      });
      if (!existing) return reply.status(404).send({ success: false, message: "Product not found" });
      if (existing.isActive) {
        return reply.send({
          success: true,
          message: "Product already active",
          data: serializeProduct(existing),
        });
      }

      const restored = await fastify.prisma.$transaction(async (tx) => {
        const product = await tx.product.update({
          where: { id: existing.id },
          data: { isActive: true, archivedAt: null },
          include: { category: { select: { name: true } }, brand: { select: { name: true } } },
        });
        await recordAudit(tx, request, {
          resource: "PRODUCT",
          action: "ARCHIVE",
          entityType: "Product",
          entityId: product.id,
          summary: `Restored product ${product.sku}`,
        });
        return product;
      });
      return reply.send({ success: true, message: "Product restored", data: serializeProduct(restored) });
    }
  );
}

export async function productDeleteRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/bulk",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("PRODUCT", "ARCHIVE")],
      schema: { tags: ["Catalog"], summary: "Bulk permanently delete unused products" },
    },
    async (request, reply) => {
      const parsed = bulkDeleteProductsSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({
          success: false,
          message: "Invalid bulk delete payload",
          errors: parsed.error.flatten().fieldErrors,
        });
      }

      const auth = request.auth!;
      const organizationId = auth.organizationId;
      const ids = [...new Set(parsed.data.ids)];
      const existing = await fastify.prisma.product.findMany({
        where: { organizationId, id: { in: ids } },
        select: { id: true, sku: true, name: true },
      });
      if (existing.length !== ids.length) {
        return reply.status(404).send({
          success: false,
          message: "One or more products were not found in this organization",
        });
      }

      const deletedCount = await fastify.prisma.$transaction(
        async (tx) => {
          let count = 0;
          for (const row of existing) {
            await purgeProductCompletely(tx, organizationId, row.id);
            await recordAudit(tx, request, {
              resource: "PRODUCT",
              action: "DELETE",
              entityType: "Product",
              entityId: row.id,
              summary: `Permanently deleted product ${row.sku} (${row.name})`,
            });
            count += 1;
          }
          return count;
        },
        { timeout: 120_000 }
      );

      return reply.send({
        success: true,
        message: `Deleted ${deletedCount} product(s)`,
        data: { deleted: deletedCount, skipped: [] as Array<{ id: string; sku: string; message: string }> },
      });
    }
  );

  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("PRODUCT", "ARCHIVE")],
      schema: { tags: ["Catalog"], summary: "Permanently delete unused product" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid product ID" });

      const organizationId = request.auth!.organizationId;
      const existing = await fastify.prisma.product.findFirst({
        where: { id, organizationId },
        select: { id: true, sku: true, name: true },
      });
      if (!existing) return reply.status(404).send({ success: false, message: "Product not found" });

      await fastify.prisma.$transaction(
        async (tx) => {
          await purgeProductCompletely(tx, organizationId, id);
          await recordAudit(tx, request, {
            resource: "PRODUCT",
            action: "DELETE",
            entityType: "Product",
            entityId: existing.id,
            summary: `Permanently deleted product ${existing.sku} (${existing.name})`,
          });
        },
        { timeout: 60_000 }
      );

      return reply.send({
        success: true,
        message: `Product ${existing.sku} permanently deleted`,
      });
    }
  );
}
