import { FastifyInstance } from "fastify";
import { Prisma } from "../../../../generated/prisma/client.js";
import { supplierListQuerySchema } from "../../../schemas/admin/suppliers/suppliers.schema.js";
import { parsePositiveIntId } from "../../../utils/audit.js";
import { allocateNextSupplierCode } from "../../../utils/supplierCode.js";

export function serializeSupplier(s: any) {
  return {
    id: String(s.id),
    code: s.code,
    name: s.name,
    contactPerson: s.contactPerson,
    phone: s.phone,
    email: s.email,
    address: s.address,
    gstin: s.gstin,
    paymentTerms: s.paymentTerms,
    isActive: s.isActive,
    archivedAt: s.archivedAt ? s.archivedAt.toISOString() : null,
  };
}

async function supplierReadRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("SUPPLIER", "READ")],
      schema: { tags: ["Contacts"], summary: "List suppliers" },
    },
    async (request, reply) => {
      const parsed = supplierListQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.status(400).send({ success: false, message: "Invalid query parameters" });
      }
      const { isActive, search, page, limit } = parsed.data;
      const where: Prisma.SupplierWhereInput = {
        organizationId: request.auth!.organizationId,
        ...(isActive !== undefined ? { isActive: isActive === "true" } : {}),
        ...(search
          ? {
              OR: [
                { name: { contains: search, mode: "insensitive" } },
                { code: { contains: search, mode: "insensitive" } },
                { phone: { contains: search, mode: "insensitive" } },
                { contactPerson: { contains: search, mode: "insensitive" } },
                { email: { contains: search, mode: "insensitive" } },
                { gstin: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      };
      const [total, items] = await Promise.all([
        fastify.prisma.supplier.count({ where }),
        fastify.prisma.supplier.findMany({
          where,
          orderBy: [{ isActive: "desc" }, { name: "asc" }],
          skip: (page - 1) * limit,
          take: limit,
        }),
      ]);
      return reply.send({
        success: true,
        data: items.map(serializeSupplier),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    }
  );

  fastify.get(
    "/next-code",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("SUPPLIER", "CREATE")],
      schema: {
        tags: ["Contacts"],
        summary: "Suggest next sequential supplier code (SUP-####)",
      },
    },
    async (request, reply) => {
      try {
        const code = await allocateNextSupplierCode(
          fastify.prisma,
          request.auth!.organizationId
        );
        return reply.send({ success: true, data: { code } });
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/suppliers/read/next-code failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while suggesting supplier code.",
        });
      }
    }
  );

  fastify.get(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("SUPPLIER", "READ")],
      schema: { tags: ["Contacts"], summary: "Get supplier detail" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid supplier ID" });
      const supplier = await fastify.prisma.supplier.findFirst({
        where: { id, organizationId: request.auth!.organizationId },
      });
      if (!supplier) return reply.status(404).send({ success: false, message: "Supplier not found" });
      return reply.send({ success: true, data: serializeSupplier(supplier) });
    }
  );
}

export default supplierReadRoutes;
