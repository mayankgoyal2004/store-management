import { FastifyInstance } from "fastify";
import { z } from "zod";
import { Prisma } from "../../../../generated/prisma/client.js";
import { productListQuerySchema } from "../../../schemas/admin/products/products.schema.js";
import { parsePositiveIntId } from "../../../utils/audit.js";
import { allocateNextProductBarcode } from "../../../utils/productBarcode.js";
import { allocateNextProductSku } from "../../../utils/productSku.js";

export function serializeProduct(p: any) {
  const storeLink = Array.isArray(p.storeProducts) ? p.storeProducts[0] : null;
  return {
    id: String(p.id),
    organizationId: String(p.organizationId),
    categoryId: String(p.categoryId),
    categoryName: p.category?.name ?? null,
    brandId: String(p.brandId),
    brandName: p.brand?.name ?? null,
    sku: p.sku,
    barcode: p.barcode,
    hsnCode: p.hsnCode ?? null,
    name: p.name,
    variant: p.variant,
    catalogKind: p.catalogKind ?? "GROCERY",
    unitQuantity: p.unitQuantity != null ? Number(p.unitQuantity) : null,
    isVeg: Boolean(p.isVeg ?? true),
    baseUnit: p.baseUnit,
    isWeightBased: p.isWeightBased,
    trackBatches: Boolean(p.trackBatches),
    requiresExpiry: Boolean(p.requiresExpiry),
    purchasePrice: Number(p.purchasePrice),
    sellingPrice: Number(p.sellingPrice),
    mrp: p.mrp !== null && p.mrp !== undefined ? Number(p.mrp) : null,
    taxRate: Number(p.taxRate),
    minStockLevel: Number(p.minStockLevel),
    imageUrl: p.imageUrl,
    isActive: p.isActive,
    archivedAt: p.archivedAt ? p.archivedAt.toISOString() : null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
    storeAvailability:
      storeLink != null
        ? {
            storeId: String(storeLink.storeId),
            isAvailable: Boolean(storeLink.isAvailable),
            sellingPriceOverride:
              storeLink.sellingPriceOverride != null
                ? Number(storeLink.sellingPriceOverride)
                : null,
            minStockLevelOverride:
              storeLink.minStockLevelOverride != null
                ? Number(storeLink.minStockLevelOverride)
                : null,
          }
        : null,
    storeStockOnHand:
      Array.isArray(p.stockBalances) && p.stockBalances[0]
        ? Number(p.stockBalances[0].onHandQty)
        : null,
  };
}

async function productReadRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("PRODUCT", "READ")],
      schema: { tags: ["Catalog"], summary: "List organization catalog products" },
    },
    async (request, reply) => {
      const parsed = productListQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.status(400).send({ success: false, message: "Invalid query parameters" });
      }
      const { storeId, categoryId, brandId, catalogKind, isActive, search, page, limit } = parsed.data;
      const auth = request.auth!;

      if (storeId !== undefined && !auth.hasPermission("PRODUCT", "READ", storeId)) {
        return reply.status(403).send({ success: false, message: "Outlet access denied" });
      }

      const where: Prisma.ProductWhereInput = {
        organizationId: auth.organizationId,
        ...(categoryId ? { categoryId } : {}),
        ...(brandId ? { brandId } : {}),
        ...(catalogKind !== "ALL" ? { catalogKind } : {}),
        ...(isActive !== undefined ? { isActive: isActive === "true" } : {}),
        ...(storeId !== undefined
          ? { storeProducts: { some: { storeId, organizationId: auth.organizationId } } }
          : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { sku: { contains: search, mode: "insensitive" } },
                { barcode: { contains: search, mode: "insensitive" } },
                { hsnCode: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      };

      const [total, products] = await Promise.all([
        fastify.prisma.product.count({ where }),
        fastify.prisma.product.findMany({
          where,
          include: {
            category: { select: { name: true } },
            brand: { select: { name: true } },
            ...(storeId !== undefined
              ? {
                  storeProducts: {
                    where: { storeId },
                    select: {
                      storeId: true,
                      isAvailable: true,
                      sellingPriceOverride: true,
                      minStockLevelOverride: true,
                    },
                    take: 1,
                  },
                  stockBalances: {
                    where: { storeId },
                    select: { onHandQty: true },
                    take: 1,
                  },
                }
              : {}),
          },
          orderBy: [{ isActive: "desc" }, { createdAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * limit,
          take: limit,
        }),
      ]);

      return reply.send({
        success: true,
        data: products.map(serializeProduct),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    }
  );

  fastify.get(
    "/next-sku",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("PRODUCT", "CREATE")],
      schema: {
        tags: ["Catalog"],
        summary: "Suggest next sequential product SKU for a category",
      },
    },
    async (request, reply) => {
      const parsed = z
        .object({ categoryId: z.coerce.number().int().positive().optional() })
        .safeParse(request.query);
      if (!parsed.success) {
        return reply.status(400).send({ success: false, message: "Invalid query parameters" });
      }

      const auth = request.auth!;
      let categorySlug: string | null = null;
      if (parsed.data.categoryId) {
        const cat = await fastify.prisma.category.findFirst({
          where: { id: parsed.data.categoryId, organizationId: auth.organizationId },
          select: { slug: true },
        });
        if (!cat) {
          return reply.status(400).send({
            success: false,
            message: "Category not found in this organization",
          });
        }
        categorySlug = cat.slug;
      }

      const sku = await allocateNextProductSku(fastify.prisma, auth.organizationId, categorySlug);
      return reply.send({ success: true, data: { sku } });
    }
  );

  fastify.get(
    "/next-barcode",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("PRODUCT", "CREATE")],
      schema: {
        tags: ["Catalog"],
        summary: "Suggest next sequential product barcode from organization settings",
      },
    },
    async (request, reply) => {
      try {
        const allocated = await allocateNextProductBarcode(
          fastify.prisma,
          request.auth!.organizationId,
        );
        return reply.send({ success: true, data: allocated });
      } catch (error: any) {
        fastify.adminLogger.error(
          `GET /admin/products/read/next-barcode failed: ${error?.message}`,
          { requestId: request.id },
        );
        return reply.status(500).send({
          success: false,
          message: error?.message || "Failed to allocate barcode",
        });
      }
    }
  );

  fastify.get(
    "/by-barcode",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("PRODUCT", "READ")],
      schema: {
        tags: ["Catalog"],
        summary: "Exact product lookup by barcode or SKU (scanner wedge)",
      },
    },
    async (request, reply) => {
      const parsed = z
        .object({
          code: z.string().trim().min(1).max(64),
        })
        .safeParse(request.query);
      if (!parsed.success) {
        return reply.status(400).send({ success: false, message: "Barcode / SKU code is required" });
      }

      const code = parsed.data.code;
      const orgId = request.auth!.organizationId;
      const product = await fastify.prisma.product.findFirst({
        where: {
          organizationId: orgId,
          isActive: true,
          OR: [
            { barcode: code },
            { sku: { equals: code, mode: "insensitive" } },
          ],
        },
        include: {
          category: { select: { name: true } },
          brand: { select: { name: true } },
        },
      });

      if (!product) {
        return reply.status(404).send({
          success: false,
          message: `No active product found for barcode / SKU "${code}"`,
        });
      }

      return reply.send({ success: true, data: serializeProduct(product) });
    }
  );

  fastify.get(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("PRODUCT", "READ")],
      schema: { tags: ["Catalog"], summary: "Get single product detail" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid product ID" });
      const product = await fastify.prisma.product.findFirst({
        where: { id, organizationId: request.auth!.organizationId },
        include: {
          category: { select: { name: true } },
          brand: { select: { name: true } },
        },
      });
      if (!product) return reply.status(404).send({ success: false, message: "Product not found" });
      return reply.send({ success: true, data: serializeProduct(product) });
    }
  );
}

export default productReadRoutes;
