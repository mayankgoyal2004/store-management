import { FastifyInstance } from "fastify";
import {
  createSupplierSchema,
  updateSupplierSchema,
} from "../../../schemas/admin/suppliers/suppliers.schema.js";
import { isUniqueViolation, parsePositiveIntId, recordAudit } from "../../../utils/audit.js";
import { serializeSupplier } from "./read.js";

export async function supplierCreateRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("SUPPLIER", "CREATE")],
      schema: { tags: ["Contacts"], summary: "Create supplier" },
    },
    async (request, reply) => {
      try {
        const parsed = createSupplierSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid supplier payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }
        const input = parsed.data;
        const created = await fastify.prisma.$transaction(async (tx) => {
          const supplier = await tx.supplier.create({
            data: {
              organizationId: request.auth!.organizationId,
              code: input.code,
              name: input.name,
              contactPerson: input.contactPerson ?? null,
              phone: input.phone,
              email: input.email ?? null,
              address: input.address ?? null,
              gstin: input.gstin ?? null,
              paymentTerms: input.paymentTerms ?? null,
            },
          });
          await recordAudit(tx, request, {
            resource: "SUPPLIER",
            action: "CREATE",
            entityType: "Supplier",
            entityId: supplier.id,
            summary: `Created supplier ${supplier.code}`,
          });
          return supplier;
        });
        return reply.status(201).send({ success: true, message: "Supplier created", data: serializeSupplier(created) });
      } catch (error: any) {
        if (isUniqueViolation(error)) {
          return reply.status(409).send({ success: false, message: "Supplier code already exists" });
        }
        fastify.adminLogger.error(`POST /admin/suppliers/create failed: ${error?.message}`, { requestId: request.id });
        return reply.status(500).send({ success: false, message: "Server error while creating supplier." });
      }
    }
  );
}

export async function supplierUpdateRoutes(fastify: FastifyInstance) {
  fastify.patch(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("SUPPLIER", "UPDATE")],
      schema: { tags: ["Contacts"], summary: "Update supplier" },
    },
    async (request, reply) => {
      try {
        const id = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!id) return reply.status(400).send({ success: false, message: "Invalid supplier ID" });
        const bodyParsed = updateSupplierSchema.safeParse(request.body);
        if (!bodyParsed.success || Object.keys(bodyParsed.data).length === 0) {
          return reply.status(400).send({ success: false, message: "Invalid or empty supplier update payload" });
        }
        const existing = await fastify.prisma.supplier.findFirst({
          where: { id, organizationId: request.auth!.organizationId },
        });
        if (!existing) return reply.status(404).send({ success: false, message: "Supplier not found" });

        const patch = bodyParsed.data;
        const updated = await fastify.prisma.$transaction(async (tx) => {
          const supplier = await tx.supplier.update({
            where: { id: existing.id },
            data: {
              ...(patch.code !== undefined ? { code: patch.code } : {}),
              ...(patch.name !== undefined ? { name: patch.name } : {}),
              ...(patch.contactPerson !== undefined ? { contactPerson: patch.contactPerson } : {}),
              ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
              ...(patch.email !== undefined ? { email: patch.email } : {}),
              ...(patch.address !== undefined ? { address: patch.address } : {}),
              ...(patch.gstin !== undefined ? { gstin: patch.gstin } : {}),
              ...(patch.paymentTerms !== undefined ? { paymentTerms: patch.paymentTerms } : {}),
            },
          });
          await recordAudit(tx, request, {
            resource: "SUPPLIER",
            action: "UPDATE",
            entityType: "Supplier",
            entityId: supplier.id,
            summary: `Updated supplier ${supplier.code}`,
          });
          return supplier;
        });
        return reply.send({ success: true, message: "Supplier updated", data: serializeSupplier(updated) });
      } catch (error: any) {
        if (isUniqueViolation(error)) {
          return reply.status(409).send({ success: false, message: "Supplier code already exists" });
        }
        fastify.adminLogger.error(`PATCH /admin/suppliers/update/:id failed: ${error?.message}`, { requestId: request.id });
        return reply.status(500).send({ success: false, message: "Server error while updating supplier." });
      }
    }
  );
}

export async function supplierArchiveRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("SUPPLIER", "ARCHIVE")],
      schema: { tags: ["Contacts"], summary: "Archive supplier" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid supplier ID" });
      const existing = await fastify.prisma.supplier.findFirst({
        where: { id, organizationId: request.auth!.organizationId },
      });
      if (!existing) return reply.status(404).send({ success: false, message: "Supplier not found" });

      const archived = await fastify.prisma.$transaction(async (tx) => {
        const supplier = await tx.supplier.update({
          where: { id: existing.id },
          data: { isActive: false, archivedAt: existing.archivedAt ?? new Date() },
        });
        await recordAudit(tx, request, {
          resource: "SUPPLIER",
          action: "ARCHIVE",
          entityType: "Supplier",
          entityId: supplier.id,
          summary: `Archived supplier ${supplier.code}`,
        });
        return supplier;
      });
      return reply.send({ success: true, message: "Supplier archived", data: serializeSupplier(archived) });
    }
  );
}
