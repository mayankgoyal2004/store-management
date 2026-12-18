import { FastifyInstance } from "fastify";
import { z } from "zod";
import { parseStoreIdParam } from "../../../schemas/admin/stores/stores.schema.js";
import { parsePositiveIntId, recordAudit } from "../../../utils/audit.js";

const storeProductUpsertSchema = z
  .object({
    isAvailable: z.boolean(),
    sellingPriceOverride: z.number().nonnegative().nullable().optional(),
    minStockLevelOverride: z.number().nonnegative().nullable().optional(),
  })
  .strict();

const storeProductListQuerySchema = z.object({
  availableOnly: z.enum(["true", "false"]).optional(),
  productId: z.coerce.number().int().positive().optional(),
  catalogKind: z.enum(["GROCERY", "CAFE"]).optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(25),
});

function serializeStoreProductRow(r: {
  id: number;
  storeId: number;
  productId: number;
  isAvailable: boolean;
  sellingPriceOverride: { toString(): string } | number | null;
  minStockLevelOverride: { toString(): string } | number | null;
  updatedAt: Date;
  product?: {
    id: number;
    sku: string;
    barcode: string | null;
    name: string;
    catalogKind?: string;
    isVeg?: boolean;
    baseUnit: string;
    isWeightBased: boolean;
    sellingPrice: { toString(): string } | number;
    mrp: { toString(): string } | number | null;
    taxRate: { toString(): string } | number;
    isActive: boolean;
    minStockLevel: { toString(): string } | number;
    category: { name: string };
    brand: { name: string };
  };
}) {
  const sellingOverride =
    r.sellingPriceOverride === null || r.sellingPriceOverride === undefined
      ? null
      : Number(r.sellingPriceOverride);
  const minStockOverride =
    r.minStockLevelOverride === null || r.minStockLevelOverride === undefined
      ? null
      : Number(r.minStockLevelOverride);
  const base = {
    id: String(r.id),
    storeId: String(r.storeId),
    productId: String(r.productId),
    isAvailable: r.isAvailable,
    sellingPriceOverride: sellingOverride,
    minStockLevelOverride: minStockOverride,
    updatedAt: r.updatedAt.toISOString(),
  };
  if (!r.product) return base;
  const catalogSelling = Number(r.product.sellingPrice);
  const catalogMinStock = Number(r.product.minStockLevel);
  return {
    ...base,
    effectiveSellingPrice: sellingOverride ?? catalogSelling,
    effectiveMinStockLevel: minStockOverride ?? catalogMinStock,
    product: {
      id: String(r.product.id),
      sku: r.product.sku,
      barcode: r.product.barcode,
      name: r.product.name,
      catalogKind: r.product.catalogKind ?? "GROCERY",
      isVeg: Boolean(r.product.isVeg ?? true),
      baseUnit: r.product.baseUnit,
      isWeightBased: r.product.isWeightBased,
      sellingPrice: catalogSelling,
      mrp: r.product.mrp === null || r.product.mrp === undefined ? null : Number(r.product.mrp),
      taxRate: Number(r.product.taxRate),
      isActive: r.product.isActive,
      categoryName: r.product.category.name,
      brandName: r.product.brand.name,
    },
  };
}

async function storeProductRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/read/:id",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("STORE_PRODUCT", "READ", (req) =>
          parseStoreIdParam((req.params as { id?: unknown }).id)
        ),
      ],
      schema: {
        tags: ["Stores", "Catalog"],
        summary: "List outlet-level product availability and price overrides",
      },
    },
    async (request, reply) => {
      try {
        const storeId = parseStoreIdParam((request.params as { id?: unknown }).id);
        if (!storeId) {
          return reply.status(400).send({ success: false, message: "Invalid outlet ID" });
        }

        const queryParsed = storeProductListQuerySchema.safeParse(request.query);
        if (!queryParsed.success) {
          return reply.status(400).send({ success: false, message: "Invalid query parameters" });
        }

        const auth = request.auth!;
        const store = await fastify.prisma.store.findFirst({
          where: { id: storeId, organizationId: auth.organizationId },
        });
        if (!store) {
          return reply.status(404).send({ success: false, message: "Outlet not found" });
        }

        const { availableOnly, productId, catalogKind, search, page, limit } = queryParsed.data;
        const where = {
          organizationId: auth.organizationId,
          storeId,
          ...(productId ? { productId } : {}),
          ...(availableOnly !== undefined ? { isAvailable: availableOnly === "true" } : {}),
          ...(catalogKind || search
            ? {
                product: {
                  ...(catalogKind ? { catalogKind, isActive: true } : {}),
                  ...(search
                    ? {
                        OR: [
                          { name: { contains: search, mode: "insensitive" as const } },
                          { sku: { contains: search, mode: "insensitive" as const } },
                          { barcode: { contains: search, mode: "insensitive" as const } },
                        ],
                      }
                    : {}),
                },
              }
            : {}),
        };

        const [total, rows] = await Promise.all([
          fastify.prisma.storeProduct.count({ where }),
          fastify.prisma.storeProduct.findMany({
            where,
            include: {
              product: {
                include: { category: true, brand: true },
              },
            },
            orderBy: { productId: "asc" },
            skip: (page - 1) * limit,
            take: limit,
          }),
        ]);

        return reply.send({
          success: true,
          data: rows.map((r) => serializeStoreProductRow(r)),
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/stores/products/read/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while loading outlet products.",
        });
      }
    }
  );

  fastify.put(
    "/update/:id/:productId",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("STORE_PRODUCT", "UPDATE", (req) =>
          parseStoreIdParam((req.params as { id?: unknown }).id)
        ),
      ],
      schema: {
        tags: ["Stores", "Catalog"],
        summary: "Set outlet availability and optional price/reorder override for a product",
      },
    },
    async (request, reply) => {
      try {
        const params = request.params as { id?: unknown; productId?: unknown };
        const storeId = parseStoreIdParam(params.id);
        const productId = parsePositiveIntId(params.productId);
        if (!storeId || !productId) {
          return reply.status(400).send({
            success: false,
            message: "Invalid outlet or product ID",
          });
        }

        const bodyParsed = storeProductUpsertSchema.safeParse(request.body);
        if (!bodyParsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid store product configuration",
            errors: bodyParsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const [store, product] = await Promise.all([
          fastify.prisma.store.findFirst({
            where: { id: storeId, organizationId: auth.organizationId },
          }),
          fastify.prisma.product.findFirst({
            where: { id: productId, organizationId: auth.organizationId },
          }),
        ]);

        if (!store || !product) {
          return reply.status(404).send({
            success: false,
            message: "Outlet or product not found in this organization",
          });
        }

        const input = bodyParsed.data;
        const saved = await fastify.prisma.$transaction(async (tx) => {
          const row = await tx.storeProduct.upsert({
            where: { storeId_productId: { storeId, productId } },
            update: {
              isAvailable: input.isAvailable,
              ...(input.sellingPriceOverride !== undefined
                ? {
                    sellingPriceOverride:
                      input.sellingPriceOverride === null
                        ? null
                        : input.sellingPriceOverride.toFixed(2),
                  }
                : {}),
              ...(input.minStockLevelOverride !== undefined
                ? {
                    minStockLevelOverride:
                      input.minStockLevelOverride === null
                        ? null
                        : input.minStockLevelOverride.toFixed(3),
                  }
                : {}),
            },
            create: {
              organizationId: auth.organizationId,
              storeId,
              productId,
              isAvailable: input.isAvailable,
              sellingPriceOverride:
                input.sellingPriceOverride != null
                  ? input.sellingPriceOverride.toFixed(2)
                  : null,
              minStockLevelOverride:
                input.minStockLevelOverride != null
                  ? input.minStockLevelOverride.toFixed(3)
                  : null,
            },
          });

          await recordAudit(tx, request, {
            storeId,
            resource: "STORE_PRODUCT",
            action: "UPDATE",
            entityType: "StoreProduct",
            entityId: row.id,
            summary: `Updated ${product.sku} availability=${row.isAvailable} at ${store.code}`,
            changes: {
              isAvailable: row.isAvailable,
              sellingPriceOverride: row.sellingPriceOverride?.toString() ?? null,
              minStockLevelOverride: row.minStockLevelOverride?.toString() ?? null,
            },
          });

          return row;
        });

        return reply.send({
          success: true,
          message: "Outlet product configuration saved",
          data: serializeStoreProductRow(saved),
        });
      } catch (error: any) {
        fastify.adminLogger.error(
          `PUT /admin/stores/products/update/:id/:productId failed: ${error?.message}`,
          { requestId: request.id }
        );
        return reply.status(500).send({
          success: false,
          message: "Server error while updating outlet product.",
        });
      }
    }
  );
}

export default storeProductRoutes;
