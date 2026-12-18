import type { FastifyInstance } from "fastify";
import {
  createOfferSchema,
  updateOfferSchema,
} from "../../../schemas/admin/offers/offers.schema.js";
import { isUniqueViolation, parsePositiveIntId, recordAudit } from "../../../utils/audit.js";
import { offerInclude, serializeOffer } from "./read.js";

function parseDateOnlyUtc(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

function validateOfferRules(input: {
  type: "PERCENTAGE" | "FIXED" | "BOGO";
  value: number;
  scope: "ALL" | "CATEGORY" | "PRODUCT";
  categoryId: number | null;
  productId: number | null;
  startDate: Date;
  endDate: Date;
}): string | null {
  if (input.endDate.getTime() < input.startDate.getTime()) {
    return "End date must be on or after start date";
  }
  if (input.type === "PERCENTAGE" && (input.value <= 0 || input.value > 100)) {
    return "Percentage discount value must be between 1 and 100";
  }
  if (input.type === "FIXED" && input.value <= 0) {
    return "Fixed discount value must be greater than 0";
  }
  if (input.scope === "CATEGORY" && !input.categoryId) {
    return "Category is required when offer scope is CATEGORY";
  }
  if (input.scope === "PRODUCT" && !input.productId) {
    return "Product is required when offer scope is PRODUCT";
  }
  return null;
}

export async function offerCreateRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("OFFER", "CREATE")],
      schema: { tags: ["Offers"], summary: "Create offer or coupon campaign" },
    },
    async (request, reply) => {
      try {
        const parsed = createOfferSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid offer payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const input = parsed.data;
        const storeId = input.storeId ?? null;
        const categoryId = input.scope === "CATEGORY" ? (input.categoryId ?? null) : null;
        const productId = input.scope === "PRODUCT" ? (input.productId ?? null) : null;
        const startDate = parseDateOnlyUtc(input.startDate);
        const endDate = parseDateOnlyUtc(input.endDate);
        const normalizedValue = input.type === "BOGO" ? 0 : input.value;

        const ruleError = validateOfferRules({
          type: input.type,
          value: normalizedValue,
          scope: input.scope,
          categoryId,
          productId,
          startDate,
          endDate,
        });
        if (ruleError) {
          return reply.status(400).send({ success: false, message: ruleError });
        }

        if (storeId === null) {
          if (!auth.isOrgWide) {
            return reply.status(403).send({
              success: false,
              message: "Only organization-wide users can create all-outlet offers",
            });
          }
        } else {
          if (!auth.hasPermission("OFFER", "CREATE", storeId)) {
            return reply.status(403).send({ success: false, message: "Outlet access denied" });
          }
          const store = await fastify.prisma.store.findFirst({
            where: { id: storeId, organizationId: auth.organizationId, isActive: true },
            select: { id: true },
          });
          if (!store) {
            return reply.status(404).send({ success: false, message: "Outlet not found" });
          }
        }

        if (categoryId !== null) {
          const category = await fastify.prisma.category.findFirst({
            where: { id: categoryId, organizationId: auth.organizationId, isActive: true },
            select: { id: true },
          });
          if (!category) {
            return reply.status(404).send({ success: false, message: "Category not found" });
          }
        }

        if (productId !== null) {
          const product = await fastify.prisma.product.findFirst({
            where: { id: productId, organizationId: auth.organizationId, isActive: true },
            select: { id: true },
          });
          if (!product) {
            return reply.status(404).send({ success: false, message: "Product not found" });
          }
        }

        const created = await fastify.prisma.$transaction(async (tx) => {
          const offer = await tx.offer.create({
            data: {
              organizationId: auth.organizationId,
              code: input.code,
              name: input.name,
              type: input.type,
              value: normalizedValue.toFixed(2),
              scope: input.scope,
              categoryId,
              productId,
              storeId,
              minOrderAmount: input.minOrderAmount.toFixed(2),
              startDate,
              endDate,
              isActive: input.isActive,
            },
            include: offerInclude,
          });

          await recordAudit(tx, request, {
            resource: "OFFER",
            action: "CREATE",
            entityType: "Offer",
            entityId: offer.id,
            storeId: offer.storeId,
            summary: `Created offer ${offer.code}`,
          });

          return offer;
        });

        return reply.status(201).send({
          success: true,
          message: "Offer created",
          data: serializeOffer(created),
        });
      } catch (error: any) {
        if (isUniqueViolation(error)) {
          return reply.status(409).send({
            success: false,
            message: "Coupon code already exists in this organization",
          });
        }
        fastify.adminLogger.error(`POST /admin/offers/create failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while creating offer." });
      }
    }
  );
}

export async function offerUpdateRoutes(fastify: FastifyInstance) {
  fastify.patch(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("OFFER", "UPDATE")],
      schema: { tags: ["Offers"], summary: "Update or toggle offer" },
    },
    async (request, reply) => {
      try {
        const id = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!id) return reply.status(400).send({ success: false, message: "Invalid offer ID" });

        const bodyParsed = updateOfferSchema.safeParse(request.body);
        if (!bodyParsed.success || Object.keys(bodyParsed.data).length === 0) {
          return reply.status(400).send({
            success: false,
            message: "Invalid or empty offer update payload",
          });
        }

        const auth = request.auth!;
        const existing = await fastify.prisma.offer.findFirst({
          where: { id, organizationId: auth.organizationId, archivedAt: null },
        });
        if (!existing) return reply.status(404).send({ success: false, message: "Offer not found" });

        if (existing.storeId === null) {
          if (!auth.isOrgWide) {
            return reply.status(403).send({
              success: false,
              message: "Only organization-wide users can modify all-outlet offers",
            });
          }
        } else if (!auth.hasPermission("OFFER", "UPDATE", existing.storeId)) {
          return reply.status(403).send({ success: false, message: "Outlet access denied" });
        }

        const patch = bodyParsed.data;
        const nextType = patch.type ?? existing.type;
        const nextValue =
          nextType === "BOGO" ? 0 : patch.value !== undefined ? patch.value : Number(existing.value);
        const nextScope = patch.scope ?? existing.scope;
        const nextCategoryId =
          nextScope === "CATEGORY"
            ? patch.categoryId !== undefined
              ? patch.categoryId
              : existing.categoryId
            : null;
        const nextProductId =
          nextScope === "PRODUCT"
            ? patch.productId !== undefined
              ? patch.productId
              : existing.productId
            : null;
        const nextStoreId = patch.storeId !== undefined ? patch.storeId : existing.storeId;
        const nextStartDate = patch.startDate ? parseDateOnlyUtc(patch.startDate) : existing.startDate;
        const nextEndDate = patch.endDate ? parseDateOnlyUtc(patch.endDate) : existing.endDate;

        const ruleError = validateOfferRules({
          type: nextType,
          value: nextValue,
          scope: nextScope,
          categoryId: nextCategoryId,
          productId: nextProductId,
          startDate: nextStartDate,
          endDate: nextEndDate,
        });
        if (ruleError) {
          return reply.status(400).send({ success: false, message: ruleError });
        }

        if (nextStoreId === null) {
          if (!auth.isOrgWide) {
            return reply.status(403).send({
              success: false,
              message: "Only organization-wide users can assign all-outlet scope",
            });
          }
        } else {
          if (!auth.hasPermission("OFFER", "UPDATE", nextStoreId)) {
            return reply.status(403).send({ success: false, message: "Outlet access denied" });
          }
          const store = await fastify.prisma.store.findFirst({
            where: { id: nextStoreId, organizationId: auth.organizationId, isActive: true },
            select: { id: true },
          });
          if (!store) {
            return reply.status(404).send({ success: false, message: "Outlet not found" });
          }
        }

        if (nextCategoryId !== null) {
          const category = await fastify.prisma.category.findFirst({
            where: { id: nextCategoryId, organizationId: auth.organizationId, isActive: true },
            select: { id: true },
          });
          if (!category) {
            return reply.status(404).send({ success: false, message: "Category not found" });
          }
        }

        if (nextProductId !== null) {
          const product = await fastify.prisma.product.findFirst({
            where: { id: nextProductId, organizationId: auth.organizationId, isActive: true },
            select: { id: true },
          });
          if (!product) {
            return reply.status(404).send({ success: false, message: "Product not found" });
          }
        }

        const updated = await fastify.prisma.$transaction(async (tx) => {
          const offer = await tx.offer.update({
            where: { id: existing.id },
            data: {
              ...(patch.code !== undefined ? { code: patch.code } : {}),
              ...(patch.name !== undefined ? { name: patch.name } : {}),
              type: nextType,
              value: nextValue.toFixed(2),
              scope: nextScope,
              categoryId: nextCategoryId,
              productId: nextProductId,
              storeId: nextStoreId,
              ...(patch.minOrderAmount !== undefined
                ? { minOrderAmount: patch.minOrderAmount.toFixed(2) }
                : {}),
              startDate: nextStartDate,
              endDate: nextEndDate,
              ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
            },
            include: offerInclude,
          });

          await recordAudit(tx, request, {
            resource: "OFFER",
            action: "UPDATE",
            entityType: "Offer",
            entityId: offer.id,
            storeId: offer.storeId,
            summary: `Updated offer ${offer.code}`,
          });

          return offer;
        });

        return reply.send({
          success: true,
          message: "Offer updated",
          data: serializeOffer(updated),
        });
      } catch (error: any) {
        if (isUniqueViolation(error)) {
          return reply.status(409).send({
            success: false,
            message: "Coupon code already exists in this organization",
          });
        }
        fastify.adminLogger.error(`PATCH /admin/offers/update/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while updating offer." });
      }
    }
  );
}

export async function offerArchiveRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("OFFER", "ARCHIVE")],
      schema: { tags: ["Offers"], summary: "Archive offer" },
    },
    async (request, reply) => {
      const id = parsePositiveIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid offer ID" });

      const auth = request.auth!;
      const existing = await fastify.prisma.offer.findFirst({
        where: { id, organizationId: auth.organizationId },
      });
      if (!existing) return reply.status(404).send({ success: false, message: "Offer not found" });

      if (existing.storeId === null) {
        if (!auth.isOrgWide) {
          return reply.status(403).send({
            success: false,
            message: "Only organization-wide users can archive all-outlet offers",
          });
        }
      } else if (!auth.hasPermission("OFFER", "ARCHIVE", existing.storeId)) {
        return reply.status(403).send({ success: false, message: "Outlet access denied" });
      }

      const archived = await fastify.prisma.$transaction(async (tx) => {
        const offer = await tx.offer.update({
          where: { id: existing.id },
          data: { isActive: false, archivedAt: existing.archivedAt ?? new Date() },
          include: offerInclude,
        });
        await recordAudit(tx, request, {
          resource: "OFFER",
          action: "ARCHIVE",
          entityType: "Offer",
          entityId: offer.id,
          storeId: offer.storeId,
          summary: `Archived offer ${offer.code}`,
        });
        return offer;
      });

      return reply.send({
        success: true,
        message: "Offer archived",
        data: serializeOffer(archived),
      });
    }
  );
}
