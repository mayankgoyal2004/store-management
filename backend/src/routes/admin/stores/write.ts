import { FastifyInstance } from "fastify";
import {
  createStoreSchema,
  parseStoreIdParam,
  storeIdParamSchema,
  updateStoreSchema,
} from "../../../schemas/admin/stores/stores.schema.js";
import { isUniqueViolation, recordAudit } from "../../../utils/audit.js";
import { serializeStore } from "./read.js";

export async function storeCreateRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("STORE", "CREATE")],
      schema: {
        tags: ["Stores"],
        summary: "Create a new store outlet",
      },
    },
    async (request, reply) => {
      try {
        const parsed = createStoreSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid store payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const input = parsed.data;

        const created = await fastify.prisma.$transaction(async (tx) => {
          const store = await tx.store.create({
            data: {
              organizationId: auth.organizationId,
              code: input.code,
              name: input.name,
              city: input.city,
              address: input.address,
              phone: input.phone,
              email: input.email ?? null,
              gstin: input.gstin ?? null,
              timezone: input.timezone ?? null,
              businessDayCutoffMinute: input.businessDayCutoffMinute ?? null,
              is24x7: input.is24x7,
              groceryEnabled: input.groceryEnabled,
              cafeEnabled: input.cafeEnabled,
              openedAt: input.openedAt ? new Date(input.openedAt) : null,
            },
          });

          await recordAudit(tx, request, {
            storeId: store.id,
            resource: "STORE",
            action: "CREATE",
            entityType: "Store",
            entityId: store.id,
            summary: `Created outlet ${store.code} (${store.name})`,
          });

          return store;
        });

        return reply.status(201).send({
          success: true,
          message: "Outlet created",
          data: serializeStore(created),
        });
      } catch (error: any) {
        if (isUniqueViolation(error)) {
          return reply.status(409).send({
            success: false,
            message: "Store code already exists in this organization",
          });
        }
        fastify.adminLogger.error(`POST /admin/stores/create failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while creating outlet.",
        });
      }
    }
  );
}

export async function storeUpdateRoutes(fastify: FastifyInstance) {
  fastify.patch(
    "/:id",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("STORE", "UPDATE", (req) =>
          parseStoreIdParam((req.params as { id?: unknown }).id)
        ),
      ],
      schema: {
        tags: ["Stores"],
        summary: "Update an authorized store outlet",
      },
    },
    async (request, reply) => {
      try {
        const paramParsed = storeIdParamSchema.safeParse(request.params);
        if (!paramParsed.success) {
          return reply.status(400).send({ success: false, message: "Invalid outlet ID" });
        }

        const bodyParsed = updateStoreSchema.safeParse(request.body);
        if (!bodyParsed.success || Object.keys(bodyParsed.data).length === 0) {
          return reply.status(400).send({
            success: false,
            message: "Invalid or empty store update payload",
          });
        }

        const auth = request.auth!;
        const existing = await fastify.prisma.store.findFirst({
          where: { id: paramParsed.data.id, organizationId: auth.organizationId },
        });
        if (!existing) {
          return reply.status(404).send({ success: false, message: "Outlet not found" });
        }

        const patch = bodyParsed.data;
        const nextGrocery = patch.groceryEnabled ?? existing.groceryEnabled;
        const nextCafe = patch.cafeEnabled ?? existing.cafeEnabled;
        if (!nextGrocery && !nextCafe) {
          return reply.status(400).send({
            success: false,
            message: "Enable at least one module: grocery or cafe",
          });
        }

        const updated = await fastify.prisma.$transaction(async (tx) => {
          const store = await tx.store.update({
            where: { id: existing.id },
            data: {
              ...(patch.code !== undefined ? { code: patch.code } : {}),
              ...(patch.name !== undefined ? { name: patch.name } : {}),
              ...(patch.city !== undefined ? { city: patch.city } : {}),
              ...(patch.address !== undefined ? { address: patch.address } : {}),
              ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
              ...(patch.email !== undefined ? { email: patch.email } : {}),
              ...(patch.gstin !== undefined ? { gstin: patch.gstin } : {}),
              ...(patch.timezone !== undefined ? { timezone: patch.timezone } : {}),
              ...(patch.businessDayCutoffMinute !== undefined
                ? { businessDayCutoffMinute: patch.businessDayCutoffMinute }
                : {}),
              ...(patch.is24x7 !== undefined ? { is24x7: patch.is24x7 } : {}),
              ...(patch.groceryEnabled !== undefined ? { groceryEnabled: patch.groceryEnabled } : {}),
              ...(patch.cafeEnabled !== undefined ? { cafeEnabled: patch.cafeEnabled } : {}),
              ...(patch.openedAt !== undefined
                ? { openedAt: patch.openedAt ? new Date(patch.openedAt) : null }
                : {}),
            },
          });

          await recordAudit(tx, request, {
            storeId: store.id,
            resource: "STORE",
            action: "UPDATE",
            entityType: "Store",
            entityId: store.id,
            summary: `Updated outlet ${store.code}`,
            changes: { updatedFields: Object.keys(patch) },
          });

          return store;
        });

        return reply.send({
          success: true,
          message: "Outlet updated",
          data: serializeStore(updated),
        });
      } catch (error: any) {
        if (isUniqueViolation(error)) {
          return reply.status(409).send({
            success: false,
            message: "Store code already exists in this organization",
          });
        }
        fastify.adminLogger.error(`PATCH /admin/stores/update/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while updating outlet.",
        });
      }
    }
  );
}

export async function storeArchiveRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("STORE", "ARCHIVE", (req) =>
          parseStoreIdParam((req.params as { id?: unknown }).id)
        ),
      ],
      schema: {
        tags: ["Stores"],
        summary: "Deactivate and archive an outlet",
      },
    },
    async (request, reply) => {
      try {
        const paramParsed = storeIdParamSchema.safeParse(request.params);
        if (!paramParsed.success) {
          return reply.status(400).send({ success: false, message: "Invalid outlet ID" });
        }

        const auth = request.auth!;
        const existing = await fastify.prisma.store.findFirst({
          where: { id: paramParsed.data.id, organizationId: auth.organizationId },
        });
        if (!existing) {
          return reply.status(404).send({ success: false, message: "Outlet not found" });
        }

        const archived = await fastify.prisma.$transaction(async (tx) => {
          const store = await tx.store.update({
            where: { id: existing.id },
            data: { isActive: false, archivedAt: existing.archivedAt ?? new Date() },
          });

          await recordAudit(tx, request, {
            storeId: store.id,
            resource: "STORE",
            action: "ARCHIVE",
            entityType: "Store",
            entityId: store.id,
            summary: `Archived outlet ${store.code}`,
          });

          return store;
        });

        return reply.send({
          success: true,
          message: "Outlet archived",
          data: serializeStore(archived),
        });
      } catch (error: any) {
        fastify.adminLogger.error(`POST /admin/stores/archive/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while archiving outlet.",
        });
      }
    }
  );
}

export async function storeRestoreRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("STORE", "ARCHIVE", (req) =>
          parseStoreIdParam((req.params as { id?: unknown }).id)
        ),
      ],
      schema: {
        tags: ["Stores"],
        summary: "Reactivate an archived outlet",
      },
    },
    async (request, reply) => {
      try {
        const paramParsed = storeIdParamSchema.safeParse(request.params);
        if (!paramParsed.success) {
          return reply.status(400).send({ success: false, message: "Invalid outlet ID" });
        }

        const auth = request.auth!;
        const existing = await fastify.prisma.store.findFirst({
          where: { id: paramParsed.data.id, organizationId: auth.organizationId },
        });
        if (!existing) {
          return reply.status(404).send({ success: false, message: "Outlet not found" });
        }

        const restored = await fastify.prisma.$transaction(async (tx) => {
          const store = await tx.store.update({
            where: { id: existing.id },
            data: { isActive: true, archivedAt: null },
          });

          await recordAudit(tx, request, {
            storeId: store.id,
            resource: "STORE",
            action: "UPDATE",
            entityType: "Store",
            entityId: store.id,
            summary: `Restored outlet ${store.code}`,
          });

          return store;
        });

        return reply.send({
          success: true,
          message: "Outlet restored",
          data: serializeStore(restored),
        });
      } catch (error: any) {
        fastify.adminLogger.error(`POST /admin/stores/restore/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while restoring outlet.",
        });
      }
    }
  );
}
