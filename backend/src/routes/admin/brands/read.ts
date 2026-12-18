import { FastifyInstance } from "fastify";
import { Prisma } from "../../../../generated/prisma/client.js";
import { brandListQuerySchema } from "../../../schemas/admin/brands/brands.schema.js";
import { parsePositiveIntId } from "../../../utils/audit.js";

export function serializeBrand(b: any) {
  return {
    id: String(b.id),
    name: b.name,
    country: b.country,
    isActive: b.isActive,
    archivedAt: b.archivedAt ? b.archivedAt.toISOString() : null,
  };
}

async function brandReadRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("BRAND", "READ")],
      schema: { tags: ["Catalog"], summary: "List brands" },
    },
    async (request, reply) => {
      const parsed = brandListQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.status(400).send({ success: false, message: "Invalid query parameters" });
      }
      const { isActive, search, page, limit } = parsed.data;
      const where: Prisma.BrandWhereInput = {
        organizationId: request.auth!.organizationId,
        ...(isActive !== undefined ? { isActive: isActive === "true" } : {}),
        ...(search ? { name: { contains: search, mode: "insensitive" } } : {}),
      };
      const [total, items] = await Promise.all([
        fastify.prisma.brand.count({ where }),
        fastify.prisma.brand.findMany({
          where,
          orderBy: { name: "asc" },
          skip: (page - 1) * limit,
          take: limit,
        }),
      ]);
      return reply.send({
        success: true,
        data: items.map(serializeBrand),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    }
  );

  fastify.get(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("BRAND", "READ")],
      schema: { tags: ["Catalog"], summary: "Get brand detail" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid brand ID" });
      const brand = await fastify.prisma.brand.findFirst({
        where: { id, organizationId: request.auth!.organizationId },
      });
      if (!brand) return reply.status(404).send({ success: false, message: "Brand not found" });
      return reply.send({ success: true, data: serializeBrand(brand) });
    }
  );
}

export default brandReadRoutes;
