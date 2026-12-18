import { FastifyInstance } from "fastify";
import {
  createCategorySchema,
  updateCategorySchema,
} from "../../../schemas/admin/categories/categories.schema.js";
import { isUniqueViolation, parsePositiveIntId, recordAudit } from "../../../utils/audit.js";
import { serializeCategory } from "./read.js";

export async function categoryCreateRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CATEGORY", "CREATE")],
      schema: { tags: ["Catalog"], summary: "Create category" },
    },
    async (request, reply) => {
      try {
        const parsed = createCategorySchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid category payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const input = parsed.data;
        const created = await fastify.prisma.$transaction(async (tx) => {
          const cat = await tx.category.create({
            data: {
              organizationId: auth.organizationId,
              name: input.name,
              slug: input.slug,
              defaultGstRate: input.defaultGstRate.toFixed(2),
              description: input.description ?? null,
            },
          });
          await recordAudit(tx, request, {
            resource: "CATEGORY",
            action: "CREATE",
            entityType: "Category",
            entityId: cat.id,
            summary: `Created category ${cat.name}`,
          });
          return cat;
        });

        return reply.status(201).send({
          success: true,
          message: "Category created",
          data: serializeCategory(created),
        });
      } catch (error: any) {
        if (isUniqueViolation(error)) {
          return reply.status(409).send({
            success: false,
            message: "Category name or slug already exists",
          });
        }
        fastify.adminLogger.error(`POST /admin/categories/create failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while creating category." });
      }
    }
  );
}

export async function categoryUpdateRoutes(fastify: FastifyInstance) {
  fastify.patch(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CATEGORY", "UPDATE")],
      schema: { tags: ["Catalog"], summary: "Update category" },
    },
    async (request, reply) => {
      try {
        const id = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!id) return reply.status(400).send({ success: false, message: "Invalid category ID" });

        const bodyParsed = updateCategorySchema.safeParse(request.body);
        if (!bodyParsed.success || Object.keys(bodyParsed.data).length === 0) {
          return reply.status(400).send({ success: false, message: "Invalid or empty category update payload" });
        }

        const existing = await fastify.prisma.category.findFirst({
          where: { id, organizationId: request.auth!.organizationId },
        });
        if (!existing) return reply.status(404).send({ success: false, message: "Category not found" });

        const patch = bodyParsed.data;
        const updated = await fastify.prisma.$transaction(async (tx) => {
          const cat = await tx.category.update({
            where: { id: existing.id },
            data: {
              ...(patch.name !== undefined ? { name: patch.name } : {}),
              ...(patch.slug !== undefined ? { slug: patch.slug } : {}),
              ...(patch.defaultGstRate !== undefined
                ? { defaultGstRate: patch.defaultGstRate.toFixed(2) }
                : {}),
              ...(patch.description !== undefined ? { description: patch.description } : {}),
            },
          });
          await recordAudit(tx, request, {
            resource: "CATEGORY",
            action: "UPDATE",
            entityType: "Category",
            entityId: cat.id,
            summary: `Updated category ${cat.name}`,
          });
          return cat;
        });

        return reply.send({ success: true, message: "Category updated", data: serializeCategory(updated) });
      } catch (error: any) {
        if (isUniqueViolation(error)) {
          return reply.status(409).send({ success: false, message: "Category name or slug already exists" });
        }
        fastify.adminLogger.error(`PATCH /admin/categories/update/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while updating category." });
      }
    }
  );
}

export async function categoryArchiveRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CATEGORY", "ARCHIVE")],
      schema: { tags: ["Catalog"], summary: "Archive category" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid category ID" });
      const existing = await fastify.prisma.category.findFirst({
        where: { id, organizationId: request.auth!.organizationId },
      });
      if (!existing) return reply.status(404).send({ success: false, message: "Category not found" });

      const archived = await fastify.prisma.$transaction(async (tx) => {
        const cat = await tx.category.update({
          where: { id: existing.id },
          data: { isActive: false, archivedAt: existing.archivedAt ?? new Date() },
        });
        await recordAudit(tx, request, {
          resource: "CATEGORY",
          action: "ARCHIVE",
          entityType: "Category",
          entityId: cat.id,
          summary: `Archived category ${cat.name}`,
        });
        return cat;
      });
      return reply.send({ success: true, message: "Category archived", data: serializeCategory(archived) });
    }
  );
}

export async function categoryRestoreRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CATEGORY", "ARCHIVE")],
      schema: { tags: ["Catalog"], summary: "Restore archived category" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid category ID" });
      const existing = await fastify.prisma.category.findFirst({
        where: { id, organizationId: request.auth!.organizationId },
      });
      if (!existing) return reply.status(404).send({ success: false, message: "Category not found" });

      const restored = await fastify.prisma.$transaction(async (tx) => {
        const cat = await tx.category.update({
          where: { id: existing.id },
          data: { isActive: true, archivedAt: null },
        });
        await recordAudit(tx, request, {
          resource: "CATEGORY",
          action: "RESTORE",
          entityType: "Category",
          entityId: cat.id,
          summary: `Restored category ${cat.name}`,
        });
        return cat;
      });
      return reply.send({ success: true, message: "Category restored", data: serializeCategory(restored) });
    }
  );
}

export async function categoryDeleteRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CATEGORY", "ARCHIVE")],
      schema: { tags: ["Catalog"], summary: "Permanently delete unused category" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid category ID" });

      const organizationId = request.auth!.organizationId;
      const existing = await fastify.prisma.category.findFirst({
        where: { id, organizationId },
        select: { id: true, name: true, slug: true },
      });
      if (!existing) return reply.status(404).send({ success: false, message: "Category not found" });

      const [productCount, offerCount] = await Promise.all([
        fastify.prisma.product.count({ where: { organizationId, categoryId: id } }),
        fastify.prisma.offer.count({ where: { organizationId, categoryId: id } }),
      ]);
      if (productCount > 0) {
        return reply.status(409).send({
          success: false,
          message: `Category is used by ${productCount} product(s) and cannot be permanently deleted. Archive it instead.`,
        });
      }
      if (offerCount > 0) {
        return reply.status(409).send({
          success: false,
          message: `Category is referenced by ${offerCount} offer(s) and cannot be permanently deleted. Archive it instead.`,
        });
      }

      await fastify.prisma.$transaction(async (tx) => {
        await tx.category.delete({ where: { id } });
        await recordAudit(tx, request, {
          resource: "CATEGORY",
          action: "DELETE",
          entityType: "Category",
          entityId: existing.id,
          summary: `Permanently deleted category ${existing.name} (${existing.slug})`,
        });
      });

      return reply.send({
        success: true,
        message: `Category ${existing.name} permanently deleted`,
      });
    }
  );
}
