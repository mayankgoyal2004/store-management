import { FastifyInstance } from "fastify";
import {
  createBrandSchema,
  updateBrandSchema,
} from "../../../schemas/admin/brands/brands.schema.js";
import { isUniqueViolation, parsePositiveIntId, recordAudit } from "../../../utils/audit.js";
import { serializeBrand } from "./read.js";

export async function brandCreateRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("BRAND", "CREATE")],
      schema: { tags: ["Catalog"], summary: "Create brand" },
    },
    async (request, reply) => {
      try {
        const parsed = createBrandSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid brand payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }
        const created = await fastify.prisma.$transaction(async (tx) => {
          const brand = await tx.brand.create({
            data: {
              organizationId: request.auth!.organizationId,
              name: parsed.data.name,
              country: parsed.data.country ?? null,
            },
          });
          await recordAudit(tx, request, {
            resource: "BRAND",
            action: "CREATE",
            entityType: "Brand",
            entityId: brand.id,
            summary: `Created brand ${brand.name}`,
          });
          return brand;
        });
        return reply.status(201).send({ success: true, message: "Brand created", data: serializeBrand(created) });
      } catch (error: any) {
        if (isUniqueViolation(error)) {
          return reply.status(409).send({ success: false, message: "Brand name already exists" });
        }
        fastify.adminLogger.error(`POST /admin/brands/create failed: ${error?.message}`, { requestId: request.id });
        return reply.status(500).send({ success: false, message: "Server error while creating brand." });
      }
    }
  );
}

export async function brandUpdateRoutes(fastify: FastifyInstance) {
  fastify.patch(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("BRAND", "UPDATE")],
      schema: { tags: ["Catalog"], summary: "Update brand" },
    },
    async (request, reply) => {
      try {
        const id = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!id) return reply.status(400).send({ success: false, message: "Invalid brand ID" });
        const bodyParsed = updateBrandSchema.safeParse(request.body);
        if (!bodyParsed.success || Object.keys(bodyParsed.data).length === 0) {
          return reply.status(400).send({ success: false, message: "Invalid or empty brand update payload" });
        }
        const existing = await fastify.prisma.brand.findFirst({
          where: { id, organizationId: request.auth!.organizationId },
        });
        if (!existing) return reply.status(404).send({ success: false, message: "Brand not found" });

        const patch = bodyParsed.data;
        const updated = await fastify.prisma.$transaction(async (tx) => {
          const brand = await tx.brand.update({
            where: { id: existing.id },
            data: {
              ...(patch.name !== undefined ? { name: patch.name } : {}),
              ...(patch.country !== undefined ? { country: patch.country } : {}),
            },
          });
          await recordAudit(tx, request, {
            resource: "BRAND",
            action: "UPDATE",
            entityType: "Brand",
            entityId: brand.id,
            summary: `Updated brand ${brand.name}`,
          });
          return brand;
        });
        return reply.send({ success: true, message: "Brand updated", data: serializeBrand(updated) });
      } catch (error: any) {
        if (isUniqueViolation(error)) {
          return reply.status(409).send({ success: false, message: "Brand name already exists" });
        }
        fastify.adminLogger.error(`PATCH /admin/brands/update/:id failed: ${error?.message}`, { requestId: request.id });
        return reply.status(500).send({ success: false, message: "Server error while updating brand." });
      }
    }
  );
}

export async function brandArchiveRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("BRAND", "ARCHIVE")],
      schema: { tags: ["Catalog"], summary: "Archive brand" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid brand ID" });
      const existing = await fastify.prisma.brand.findFirst({
        where: { id, organizationId: request.auth!.organizationId },
      });
      if (!existing) return reply.status(404).send({ success: false, message: "Brand not found" });

      const archived = await fastify.prisma.$transaction(async (tx) => {
        const brand = await tx.brand.update({
          where: { id: existing.id },
          data: { isActive: false, archivedAt: existing.archivedAt ?? new Date() },
        });
        await recordAudit(tx, request, {
          resource: "BRAND",
          action: "ARCHIVE",
          entityType: "Brand",
          entityId: brand.id,
          summary: `Archived brand ${brand.name}`,
        });
        return brand;
      });
      return reply.send({ success: true, message: "Brand archived", data: serializeBrand(archived) });
    }
  );
}

export async function brandRestoreRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("BRAND", "ARCHIVE")],
      schema: { tags: ["Catalog"], summary: "Restore archived brand" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid brand ID" });
      const existing = await fastify.prisma.brand.findFirst({
        where: { id, organizationId: request.auth!.organizationId },
      });
      if (!existing) return reply.status(404).send({ success: false, message: "Brand not found" });

      const restored = await fastify.prisma.$transaction(async (tx) => {
        const brand = await tx.brand.update({
          where: { id: existing.id },
          data: { isActive: true, archivedAt: null },
        });
        await recordAudit(tx, request, {
          resource: "BRAND",
          action: "RESTORE",
          entityType: "Brand",
          entityId: brand.id,
          summary: `Restored brand ${brand.name}`,
        });
        return brand;
      });
      return reply.send({ success: true, message: "Brand restored", data: serializeBrand(restored) });
    }
  );
}

export async function brandDeleteRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("BRAND", "ARCHIVE")],
      schema: { tags: ["Catalog"], summary: "Permanently delete unused brand" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid brand ID" });

      const organizationId = request.auth!.organizationId;
      const existing = await fastify.prisma.brand.findFirst({
        where: { id, organizationId },
        select: { id: true, name: true },
      });
      if (!existing) return reply.status(404).send({ success: false, message: "Brand not found" });

      const productCount = await fastify.prisma.product.count({
        where: { organizationId, brandId: id },
      });
      if (productCount > 0) {
        return reply.status(409).send({
          success: false,
          message: `Brand is used by ${productCount} product(s) and cannot be permanently deleted. Archive it instead.`,
        });
      }

      await fastify.prisma.$transaction(async (tx) => {
        await tx.brand.delete({ where: { id } });
        await recordAudit(tx, request, {
          resource: "BRAND",
          action: "DELETE",
          entityType: "Brand",
          entityId: existing.id,
          summary: `Permanently deleted brand ${existing.name}`,
        });
      });

      return reply.send({
        success: true,
        message: `Brand ${existing.name} permanently deleted`,
      });
    }
  );
}
