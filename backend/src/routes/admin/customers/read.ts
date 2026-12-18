import { FastifyInstance } from "fastify";
import { Prisma } from "../../../../generated/prisma/client.js";
import { customerListQuerySchema } from "../../../schemas/admin/customers/customers.schema.js";
import { parsePositiveIntId } from "../../../utils/audit.js";

export function serializeCustomer(c: any, fullDetails: boolean) {
  const base = {
    id: String(c.id),
    code: c.code,
    name: c.name,
    phone: c.phone,
    membershipTier: c.membershipTier,
    isActive: c.isActive,
  };
  if (!fullDetails) return base;
  return {
    ...base,
    email: c.email,
    address: c.address,
    archivedAt: c.archivedAt ? c.archivedAt.toISOString() : null,
  };
}

async function customerReadRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CUSTOMER", "READ")],
      schema: {
        tags: ["Contacts"],
        summary: "List customers (restricted billing fields for cashiers)",
      },
    },
    async (request, reply) => {
      const parsed = customerListQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.status(400).send({ success: false, message: "Invalid query parameters" });
      }
      const auth = request.auth!;
      const fullDetails = auth.hasPermission("CUSTOMER", "UPDATE");
      const { search, isActive, sortBy, page, limit } = parsed.data;
      const phoneDigits = search ? search.replace(/\D/g, "") : "";
      const searchOr: Prisma.CustomerWhereInput[] | undefined = search
        ? [
            { name: { contains: search, mode: "insensitive" } },
            { phone: { contains: search, mode: "insensitive" } },
            { code: { contains: search, mode: "insensitive" } },
            ...(phoneDigits.length >= 3
              ? [{ phone: { contains: phoneDigits, mode: "insensitive" as const } }]
              : []),
          ]
        : undefined;
      const where: Prisma.CustomerWhereInput = {
        organizationId: auth.organizationId,
        ...(isActive !== undefined ? { isActive: isActive === "true" } : {}),
        ...(searchOr ? { OR: searchOr } : {}),
      };
      const orderBy: Prisma.CustomerOrderByWithRelationInput[] =
        sortBy === "name"
          ? [{ name: "asc" }, { id: "desc" }]
          : sortBy === "code"
            ? [{ code: "asc" }, { id: "desc" }]
            : [{ createdAt: "desc" }, { id: "desc" }];
      const [total, items] = await Promise.all([
        fastify.prisma.customer.count({ where }),
        fastify.prisma.customer.findMany({
          where,
          orderBy,
          skip: (page - 1) * limit,
          take: limit,
        }),
      ]);
      return reply.send({
        success: true,
        data: items.map((c) => serializeCustomer(c, fullDetails)),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    }
  );

  fastify.get(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CUSTOMER", "READ")],
      schema: { tags: ["Contacts"], summary: "Get customer detail" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid customer ID" });
      const auth = request.auth!;
      const customer = await fastify.prisma.customer.findFirst({
        where: { id, organizationId: auth.organizationId },
      });
      if (!customer) return reply.status(404).send({ success: false, message: "Customer not found" });
      const fullDetails = auth.hasPermission("CUSTOMER", "UPDATE");
      return reply.send({ success: true, data: serializeCustomer(customer, fullDetails) });
    }
  );
}

export default customerReadRoutes;
