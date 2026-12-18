import { FastifyInstance } from "fastify";
import { Prisma } from "../../../../generated/prisma/client.js";
import { categoryListQuerySchema } from "../../../schemas/admin/categories/categories.schema.js";
import { parsePositiveIntId } from "../../../utils/audit.js";

export function serializeCategory(c: any) {
  return {
    id: String(c.id),
    name: c.name,
    slug: c.slug,
    defaultGstRate: Number(c.defaultGstRate),
    description: c.description,
    isActive: c.isActive,
    archivedAt: c.archivedAt ? c.archivedAt.toISOString() : null,
  };
}

async function categoryReadRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CATEGORY", "READ")],
      schema: { tags: ["Catalog"], summary: "List categories" },
    },
    async (request, reply) => {
      const parsed = categoryListQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.status(400).send({ success: false, message: "Invalid query parameters" });
      }
      const auth = request.auth!;
      const { isActive, search, page, limit } = parsed.data;
      const where: Prisma.CategoryWhereInput = {
        organizationId: auth.organizationId,
        ...(isActive !== undefined ? { isActive: isActive === "true" } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { slug: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      };
      const [total, items] = await Promise.all([
        fastify.prisma.category.count({ where }),
        fastify.prisma.category.findMany({
          where,
          orderBy: { name: "asc" },
          skip: (page - 1) * limit,
          take: limit,
        }),
      ]);
      return reply.send({
        success: true,
        data: items.map(serializeCategory),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    }
  );

  fastify.get(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CATEGORY", "READ")],
      schema: { tags: ["Catalog"], summary: "Get category detail" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid category ID" });
      const cat = await fastify.prisma.category.findFirst({
        where: { id, organizationId: request.auth!.organizationId },
      });
      if (!cat) return reply.status(404).send({ success: false, message: "Category not found" });
      return reply.send({ success: true, data: serializeCategory(cat) });
    }
  );
}

export default categoryReadRoutes;
