import type { FastifyInstance } from "fastify";
import type { Prisma } from "../../../../generated/prisma/client.js";
import { offerListQuerySchema } from "../../../schemas/admin/offers/offers.schema.js";
import { parsePositiveIntId } from "../../../utils/audit.js";

export function serializeOffer(o: any) {
  return {
    id: String(o.id),
    organizationId: String(o.organizationId),
    code: o.code,
    name: o.name,
    type: o.type,
    value: Number(o.value),
    scope: o.scope,
    categoryId: o.categoryId !== null && o.categoryId !== undefined ? String(o.categoryId) : null,
    productId: o.productId !== null && o.productId !== undefined ? String(o.productId) : null,
    storeId: o.storeId !== null && o.storeId !== undefined ? String(o.storeId) : null,
    category: o.category ? { id: String(o.category.id), name: o.category.name } : null,
    product: o.product ? { id: String(o.product.id), sku: o.product.sku, name: o.product.name } : null,
    store: o.store ? { id: String(o.store.id), code: o.store.code, name: o.store.name } : null,
    minOrderAmount: Number(o.minOrderAmount),
    startDate: o.startDate instanceof Date ? o.startDate.toISOString().slice(0, 10) : String(o.startDate),
    endDate: o.endDate instanceof Date ? o.endDate.toISOString().slice(0, 10) : String(o.endDate),
    isActive: o.isActive,
    archivedAt: o.archivedAt ? o.archivedAt.toISOString() : null,
    createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : String(o.createdAt),
    updatedAt: o.updatedAt instanceof Date ? o.updatedAt.toISOString() : String(o.updatedAt),
  };
}

export const offerInclude = {
  store: { select: { id: true, code: true, name: true } },
  category: { select: { id: true, name: true } },
  product: { select: { id: true, sku: true, name: true } },
} satisfies Prisma.OfferInclude;

async function offerReadRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("OFFER", "READ")],
      schema: {
        tags: ["Offers"],
        summary: "List offers and coupon campaigns",
      },
    },
    async (request, reply) => {
      const parsed = offerListQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.status(400).send({ success: false, message: "Invalid query parameters" });
      }

      const auth = request.auth!;
      const { search, type, scope, storeId, isActive, page, limit } = parsed.data;

      if (storeId !== undefined && !auth.hasPermission("OFFER", "READ", storeId)) {
        return reply.status(403).send({ success: false, message: "Outlet access denied" });
      }

      const accessibleStoreIds = auth.accessibleStores.map((s) => s.id);
      const andFilters: Prisma.OfferWhereInput[] = [];
      if (storeId !== undefined) {
        andFilters.push({
          OR: [{ storeId: null }, { storeId }],
        });
      } else if (!auth.isOrgWide) {
        andFilters.push({
          OR: [{ storeId: null }, { storeId: { in: accessibleStoreIds } }],
        });
      }

      if (search) {
        andFilters.push({
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { code: { contains: search, mode: "insensitive" } },
          ],
        });
      }

      const where: Prisma.OfferWhereInput = {
        organizationId: auth.organizationId,
        archivedAt: null,
        ...(type ? { type } : {}),
        ...(scope ? { scope } : {}),
        ...(isActive !== undefined ? { isActive: isActive === "true" } : {}),
        ...(andFilters.length > 0 ? { AND: andFilters } : {}),
      };

      const [total, items] = await Promise.all([
        fastify.prisma.offer.count({ where }),
        fastify.prisma.offer.findMany({
          where,
          include: offerInclude,
          orderBy: [{ isActive: "desc" }, { endDate: "desc" }, { id: "desc" }],
          skip: (page - 1) * limit,
          take: limit,
        }),
      ]);

      return reply.send({
        success: true,
        data: items.map(serializeOffer),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    }
  );

  fastify.get(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("OFFER", "READ")],
      schema: {
        tags: ["Offers"],
        summary: "Get offer detail",
      },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid offer ID" });

      const auth = request.auth!;
      const offer = await fastify.prisma.offer.findFirst({
        where: { id, organizationId: auth.organizationId },
        include: offerInclude,
      });
      if (!offer) return reply.status(404).send({ success: false, message: "Offer not found" });

      if (offer.storeId !== null && !auth.hasPermission("OFFER", "READ", offer.storeId)) {
        return reply.status(403).send({ success: false, message: "Outlet access denied" });
      }

      return reply.send({ success: true, data: serializeOffer(offer) });
    }
  );
}

export default offerReadRoutes;
