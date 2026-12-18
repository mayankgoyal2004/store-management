import { FastifyInstance } from "fastify";
import {
  createCustomerSchema,
  updateCustomerSchema,
} from "../../../schemas/admin/customers/customers.schema.js";
import { isUniqueViolation, parsePositiveIntId, recordAudit } from "../../../utils/audit.js";
import { allocateNextCustomerCode } from "../../../utils/customerCode.js";
import { serializeCustomer } from "./read.js";

export async function customerCreateRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CUSTOMER", "CREATE")],
      schema: { tags: ["Contacts"], summary: "Create customer" },
    },
    async (request, reply) => {
      try {
        const parsed = createCustomerSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid customer payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }
        const auth = request.auth!;
        const input = parsed.data;

        // Retry briefly if two creates race on the same sequential code.
        let created = null as Awaited<ReturnType<typeof fastify.prisma.customer.create>> | null;
        let lastError: unknown;
        for (let attempt = 0; attempt < 5; attempt++) {
          try {
            created = await fastify.prisma.$transaction(async (tx) => {
              const code = await allocateNextCustomerCode(tx, auth.organizationId);
              const customer = await tx.customer.create({
                data: {
                  organizationId: auth.organizationId,
                  code,
                  name: input.name,
                  phone: input.phone,
                  email: input.email ?? null,
                  address: input.address ?? null,
                },
              });
              await recordAudit(tx, request, {
                resource: "CUSTOMER",
                action: "CREATE",
                entityType: "Customer",
                entityId: customer.id,
                summary: `Created customer ${customer.code}`,
              });
              return customer;
            });
            break;
          } catch (error) {
            lastError = error;
            if (!isUniqueViolation(error)) throw error;
          }
        }
        if (!created) {
          if (isUniqueViolation(lastError)) {
            return reply.status(409).send({
              success: false,
              message: "Customer code or phone already exists in this organization",
            });
          }
          throw lastError;
        }

        return reply.status(201).send({
          success: true,
          message: "Customer created",
          data: serializeCustomer(created, auth.hasPermission("CUSTOMER", "UPDATE")),
        });
      } catch (error: any) {
        if (isUniqueViolation(error)) {
          return reply.status(409).send({
            success: false,
            message: "Customer code or phone already exists in this organization",
          });
        }
        fastify.adminLogger.error(`POST /admin/customers/create failed: ${error?.message}`, { requestId: request.id });
        return reply.status(500).send({ success: false, message: "Server error while creating customer." });
      }
    }
  );
}

export async function customerUpdateRoutes(fastify: FastifyInstance) {
  fastify.patch(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CUSTOMER", "UPDATE")],
      schema: { tags: ["Contacts"], summary: "Update customer" },
    },
    async (request, reply) => {
      try {
        const id = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!id) return reply.status(400).send({ success: false, message: "Invalid customer ID" });
        const bodyParsed = updateCustomerSchema.safeParse(request.body);
        if (!bodyParsed.success || Object.keys(bodyParsed.data).length === 0) {
          return reply.status(400).send({ success: false, message: "Invalid or empty customer update payload" });
        }
        const existing = await fastify.prisma.customer.findFirst({
          where: { id, organizationId: request.auth!.organizationId },
        });
        if (!existing) return reply.status(404).send({ success: false, message: "Customer not found" });

        const patch = bodyParsed.data;
        const updated = await fastify.prisma.$transaction(async (tx) => {
          const customer = await tx.customer.update({
            where: { id: existing.id },
            data: {
              ...(patch.name !== undefined ? { name: patch.name } : {}),
              ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
              ...(patch.email !== undefined ? { email: patch.email } : {}),
              ...(patch.address !== undefined ? { address: patch.address } : {}),
            },
          });
          await recordAudit(tx, request, {
            resource: "CUSTOMER",
            action: "UPDATE",
            entityType: "Customer",
            entityId: customer.id,
            summary: `Updated customer ${customer.code}`,
          });
          return customer;
        });
        return reply.send({
          success: true,
          message: "Customer updated",
          data: serializeCustomer(updated, true),
        });
      } catch (error: any) {
        if (isUniqueViolation(error)) {
          return reply.status(409).send({
            success: false,
            message: "Customer code or phone already exists in this organization",
          });
        }
        fastify.adminLogger.error(`PATCH /admin/customers/update/:id failed: ${error?.message}`, { requestId: request.id });
        return reply.status(500).send({ success: false, message: "Server error while updating customer." });
      }
    }
  );
}

export async function customerArchiveRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CUSTOMER", "ARCHIVE")],
      schema: { tags: ["Contacts"], summary: "Archive customer (recycle bin)" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid customer ID" });
      const existing = await fastify.prisma.customer.findFirst({
        where: { id, organizationId: request.auth!.organizationId },
      });
      if (!existing) return reply.status(404).send({ success: false, message: "Customer not found" });
      if (!existing.isActive) {
        return reply.send({
          success: true,
          message: "Customer already archived",
          data: serializeCustomer(existing, true),
        });
      }

      const archived = await fastify.prisma.$transaction(async (tx) => {
        const customer = await tx.customer.update({
          where: { id: existing.id },
          data: { isActive: false, archivedAt: existing.archivedAt ?? new Date() },
        });
        await recordAudit(tx, request, {
          resource: "CUSTOMER",
          action: "ARCHIVE",
          entityType: "Customer",
          entityId: customer.id,
          summary: `Archived customer ${customer.code}`,
        });
        return customer;
      });
      return reply.send({
        success: true,
        message: "Customer archived",
        data: serializeCustomer(archived, true),
      });
    }
  );
}

export async function customerRestoreRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CUSTOMER", "ARCHIVE")],
      schema: { tags: ["Contacts"], summary: "Restore customer from recycle bin" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid customer ID" });
      const existing = await fastify.prisma.customer.findFirst({
        where: { id, organizationId: request.auth!.organizationId },
      });
      if (!existing) return reply.status(404).send({ success: false, message: "Customer not found" });
      if (existing.isActive) {
        return reply.send({
          success: true,
          message: "Customer already active",
          data: serializeCustomer(existing, true),
        });
      }

      const restored = await fastify.prisma.$transaction(async (tx) => {
        const customer = await tx.customer.update({
          where: { id: existing.id },
          data: { isActive: true, archivedAt: null },
        });
        await recordAudit(tx, request, {
          resource: "CUSTOMER",
          action: "ARCHIVE",
          entityType: "Customer",
          entityId: customer.id,
          summary: `Restored customer ${customer.code}`,
        });
        return customer;
      });
      return reply.send({
        success: true,
        message: "Customer restored",
        data: serializeCustomer(restored, true),
      });
    }
  );
}
