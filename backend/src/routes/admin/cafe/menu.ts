import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  cafeBoardQuerySchema,
  cafeMenuCategoryListQuerySchema,
  cafeMenuItemListQuerySchema,
  createCafeMenuCategorySchema,
  createCafeMenuItemSchema,
  updateCafeMenuCategorySchema,
  updateCafeMenuItemSchema,
} from "../../../schemas/admin/cafe/cafe.schema.js";
import { isUniqueViolation, parsePositiveIntId, recordAudit } from "../../../utils/audit.js";
import { parseStoreIdParam } from "../../../schemas/admin/stores/stores.schema.js";
import {
  CafeServiceError,
  assertCafeEnabledStore,
  serializeCafeMenuCategory,
  serializeCafeMenuItem,
} from "../../../services/cafe/cafeService.js";

function handleCafeError(fastify: FastifyInstance, request: FastifyRequest, reply: FastifyReply, err: any) {
  if (err instanceof CafeServiceError) {
    return reply.status(err.statusCode).send({ success: false, code: err.code, message: err.message });
  }
  fastify.adminLogger.error(`Cafe menu route error: ${err?.message}`, { requestId: request.id });
  return reply.status(500).send({ success: false, message: "Server error processing cafe menu" });
}

async function cafeMenuRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/categories/read",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("CAFE_MENU", "READ", (req) =>
          parseStoreIdParam((req.query as { storeId?: unknown }).storeId)
        ),
      ],
      schema: { tags: ["Cafe"], summary: "List cafe menu categories for an outlet" },
    },
    async (request, reply) => {
      try {
        const parsed = cafeMenuCategoryListQuerySchema.safeParse(request.query);
        if (!parsed.success) {
          return reply.status(400).send({ success: false, message: "Invalid query parameters" });
        }
        const auth = request.auth!;
        await assertCafeEnabledStore(fastify.prisma, auth.organizationId, parsed.data.storeId);

        const rows = await fastify.prisma.cafeMenuCategory.findMany({
          where: {
            organizationId: auth.organizationId,
            storeId: parsed.data.storeId,
            ...(parsed.data.includeArchived ? {} : { isActive: true, archivedAt: null }),
          },
          include: { _count: { select: { items: true } } },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        });

        return reply.send({ success: true, data: rows.map(serializeCafeMenuCategory) });
      } catch (err: any) {
        return handleCafeError(fastify, request, reply, err);
      }
    }
  );

  fastify.post(
    "/categories/create",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("CAFE_MENU", "CREATE", (req) =>
          parseStoreIdParam((req.body as { storeId?: unknown })?.storeId)
        ),
      ],
      schema: { tags: ["Cafe"], summary: "Create a cafe menu category" },
    },
    async (request, reply) => {
      try {
        const parsed = createCafeMenuCategorySchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid category payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }
        const auth = request.auth!;
        await assertCafeEnabledStore(fastify.prisma, auth.organizationId, parsed.data.storeId);

        const created = await fastify.prisma.$transaction(async (tx) => {
          const cat = await tx.cafeMenuCategory.create({
            data: {
              organizationId: auth.organizationId,
              storeId: parsed.data.storeId,
              name: parsed.data.name,
              sortOrder: parsed.data.sortOrder,
            },
            include: { _count: { select: { items: true } } },
          });
          await recordAudit(tx, request, {
            storeId: cat.storeId,
            resource: "CAFE_MENU",
            action: "CREATE",
            entityType: "CafeMenuCategory",
            entityId: cat.id,
            summary: `Created cafe menu category ${cat.name}`,
          });
          return cat;
        });

        return reply.status(201).send({
          success: true,
          message: "Menu category created",
          data: serializeCafeMenuCategory(created),
        });
      } catch (err: any) {
        if (isUniqueViolation(err)) {
          return reply.status(409).send({ success: false, message: "Category name already exists at this outlet" });
        }
        return handleCafeError(fastify, request, reply, err);
      }
    }
  );

  fastify.patch(
    "/categories/update/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CAFE_MENU", "UPDATE")],
      schema: { tags: ["Cafe"], summary: "Update a cafe menu category" },
    },
    async (request, reply) => {
      try {
        const id = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!id) return reply.status(400).send({ success: false, message: "Invalid category ID" });
        const parsed = updateCafeMenuCategorySchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid category payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const existing = await fastify.prisma.cafeMenuCategory.findFirst({
          where: { id, organizationId: auth.organizationId },
        });
        if (!existing) return reply.status(404).send({ success: false, message: "Category not found" });
        if (!auth.hasPermission("CAFE_MENU", "UPDATE", existing.storeId)) {
          return reply.status(403).send({ success: false, message: "Outlet access denied" });
        }
        await assertCafeEnabledStore(fastify.prisma, auth.organizationId, existing.storeId);

        const updated = await fastify.prisma.$transaction(async (tx) => {
          const cat = await tx.cafeMenuCategory.update({
            where: { id },
            data: {
              ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
              ...(parsed.data.sortOrder !== undefined ? { sortOrder: parsed.data.sortOrder } : {}),
              ...(parsed.data.isActive !== undefined
                ? {
                    isActive: parsed.data.isActive,
                    archivedAt: parsed.data.isActive ? null : existing.archivedAt ?? new Date(),
                  }
                : {}),
            },
            include: { _count: { select: { items: true } } },
          });
          await recordAudit(tx, request, {
            storeId: cat.storeId,
            resource: "CAFE_MENU",
            action: "UPDATE",
            entityType: "CafeMenuCategory",
            entityId: cat.id,
            summary: `Updated cafe menu category ${cat.name}`,
          });
          return cat;
        });

        return reply.send({ success: true, message: "Menu category updated", data: serializeCafeMenuCategory(updated) });
      } catch (err: any) {
        if (isUniqueViolation(err)) {
          return reply.status(409).send({ success: false, message: "Category name already exists at this outlet" });
        }
        return handleCafeError(fastify, request, reply, err);
      }
    }
  );

  fastify.post(
    "/categories/archive/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CAFE_MENU", "ARCHIVE")],
      schema: { tags: ["Cafe"], summary: "Archive a cafe menu category" },
    },
    async (request, reply) => {
      try {
        const id = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!id) return reply.status(400).send({ success: false, message: "Invalid category ID" });
        const auth = request.auth!;
        const existing = await fastify.prisma.cafeMenuCategory.findFirst({
          where: { id, organizationId: auth.organizationId },
        });
        if (!existing) return reply.status(404).send({ success: false, message: "Category not found" });
        if (!auth.hasPermission("CAFE_MENU", "ARCHIVE", existing.storeId)) {
          return reply.status(403).send({ success: false, message: "Outlet access denied" });
        }

        const archived = await fastify.prisma.$transaction(async (tx) => {
          const cat = await tx.cafeMenuCategory.update({
            where: { id },
            data: { isActive: false, archivedAt: new Date() },
            include: { _count: { select: { items: true } } },
          });
          await recordAudit(tx, request, {
            storeId: cat.storeId,
            resource: "CAFE_MENU",
            action: "ARCHIVE",
            entityType: "CafeMenuCategory",
            entityId: cat.id,
            summary: `Archived cafe menu category ${cat.name}`,
          });
          return cat;
        });

        return reply.send({ success: true, message: "Menu category archived", data: serializeCafeMenuCategory(archived) });
      } catch (err: any) {
        return handleCafeError(fastify, request, reply, err);
      }
    }
  );

  fastify.get(
    "/items/read",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("CAFE_MENU", "READ", (req) =>
          parseStoreIdParam((req.query as { storeId?: unknown }).storeId)
        ),
      ],
      schema: { tags: ["Cafe"], summary: "List cafe menu items with channel prices" },
    },
    async (request, reply) => {
      try {
        const parsed = cafeMenuItemListQuerySchema.safeParse(request.query);
        if (!parsed.success) {
          return reply.status(400).send({ success: false, message: "Invalid query parameters" });
        }
        const auth = request.auth!;
        await assertCafeEnabledStore(fastify.prisma, auth.organizationId, parsed.data.storeId);

        const rows = await fastify.prisma.cafeMenuItem.findMany({
          where: {
            organizationId: auth.organizationId,
            storeId: parsed.data.storeId,
            ...(parsed.data.menuCategoryId ? { menuCategoryId: parsed.data.menuCategoryId } : {}),
            ...(parsed.data.includeArchived ? {} : { isActive: true, archivedAt: null }),
            ...(parsed.data.availableOnly ? { isAvailable: true } : {}),
          },
          include: {
            category: { select: { id: true, name: true } },
            product: {
              select: {
                id: true,
                sku: true,
                name: true,
                catalogKind: true,
                taxRate: true,
                baseUnit: true,
                isActive: true,
              },
            },
            prices: {
              where: {
                ...(parsed.data.channel ? { channel: parsed.data.channel } : {}),
                ...(parsed.data.serviceMode ? { serviceMode: parsed.data.serviceMode } : {}),
              },
              orderBy: [{ channel: "asc" }, { serviceMode: "asc" }],
            },
            variants: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
            addons: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
          },
          orderBy: [{ sortOrder: "asc" }, { displayName: "asc" }],
        });

        // Hide grocery-linked leftovers until cleaned; cafe menu is cafe-catalog only.
        const cafeOnly = rows.filter((r) => r.product.catalogKind === "CAFE");
        return reply.send({ success: true, data: cafeOnly.map(serializeCafeMenuItem) });
      } catch (err: any) {
        return handleCafeError(fastify, request, reply, err);
      }
    }
  );

  fastify.get(
    "/board/read",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("CAFE_MENU", "READ", (req) =>
          parseStoreIdParam((req.query as { storeId?: unknown }).storeId)
        ),
      ],
      schema: {
        tags: ["Cafe"],
        summary: "Menu board for counter billing (channel + service mode prices)",
      },
    },
    async (request, reply) => {
      try {
        const parsed = cafeBoardQuerySchema.safeParse(request.query);
        if (!parsed.success) {
          return reply.status(400).send({ success: false, message: "Invalid query parameters" });
        }
        const auth = request.auth!;
        const store = await assertCafeEnabledStore(fastify.prisma, auth.organizationId, parsed.data.storeId);

        const categories = await fastify.prisma.cafeMenuCategory.findMany({
          where: {
            organizationId: auth.organizationId,
            storeId: parsed.data.storeId,
            isActive: true,
            archivedAt: null,
          },
          include: {
            items: {
              where: {
                isActive: true,
                archivedAt: null,
                isAvailable: true,
                product: { catalogKind: "CAFE", isActive: true },
              },
              include: {
                product: {
                  select: {
                    id: true,
                    sku: true,
                    name: true,
                    catalogKind: true,
                    isVeg: true,
                    taxRate: true,
                    baseUnit: true,
                    isActive: true,
                  },
                },
                prices: {
                  where: {
                    channel: parsed.data.channel,
                    serviceMode: parsed.data.serviceMode,
                    isActive: true,
                  },
                },
                variants: {
                  where: { isActive: true },
                  orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
                },
                addons: {
                  where: { isActive: true },
                  orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
                },
              },
              orderBy: [{ sortOrder: "asc" }, { displayName: "asc" }],
            },
          },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        });

        const board = categories
          .map((cat) => ({
            id: String(cat.id),
            name: cat.name,
            sortOrder: cat.sortOrder,
            items: cat.items
              .filter((item) => item.prices.length > 0)
              .map((item) => {
                const price = item.prices[0]!;
                return {
                  id: String(item.id),
                  displayName: item.displayName,
                  description: item.description,
                  productId: String(item.productId),
                  isVeg: Boolean(item.product.isVeg ?? true),
                  taxRate: Number(item.product.taxRate),
                  baseUnit: item.product.baseUnit,
                  unitPrice: Number(price.unitPrice),
                  packagingCharge: Number(price.packagingCharge),
                  variants: item.variants.map((v) => ({
                    id: String(v.id),
                    name: v.name,
                    priceDelta: Number(v.priceDelta),
                    isDefault: v.isDefault,
                  })),
                  addons: item.addons.map((a) => ({
                    id: String(a.id),
                    name: a.name,
                    priceDelta: Number(a.priceDelta),
                    maxQuantity: a.maxQuantity,
                  })),
                };
              }),
          }))
          .filter((cat) => cat.items.length > 0);

        return reply.send({
          success: true,
          data: {
            store: {
              id: String(store.id),
              code: store.code,
              name: store.name,
              cafeEnabled: store.cafeEnabled,
              groceryEnabled: store.groceryEnabled,
            },
            channel: parsed.data.channel,
            serviceMode: parsed.data.serviceMode,
            categories: board,
          },
        });
      } catch (err: any) {
        return handleCafeError(fastify, request, reply, err);
      }
    }
  );

  fastify.post(
    "/items/create",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("CAFE_MENU", "CREATE", (req) =>
          parseStoreIdParam((req.body as { storeId?: unknown })?.storeId)
        ),
      ],
      schema: { tags: ["Cafe"], summary: "Create a cafe menu item with channel prices" },
    },
    async (request, reply) => {
      try {
        const parsed = createCafeMenuItemSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid menu item payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }
        const auth = request.auth!;
        const input = parsed.data;
        await assertCafeEnabledStore(fastify.prisma, auth.organizationId, input.storeId);

        const [category, product, storeProduct] = await Promise.all([
          fastify.prisma.cafeMenuCategory.findFirst({
            where: {
              id: input.menuCategoryId,
              organizationId: auth.organizationId,
              storeId: input.storeId,
              isActive: true,
              archivedAt: null,
            },
          }),
          fastify.prisma.product.findFirst({
            where: {
              id: input.productId,
              organizationId: auth.organizationId,
              isActive: true,
              catalogKind: "CAFE",
            },
          }),
          fastify.prisma.storeProduct.findFirst({
            where: { storeId: input.storeId, productId: input.productId },
          }),
        ]);
        if (!category) return reply.status(404).send({ success: false, message: "Menu category not found" });
        if (!product) {
          return reply.status(404).send({
            success: false,
            message: "Cafe product not found — create a product with catalog kind Cafe first",
          });
        }
        if (!storeProduct) {
          return reply.status(409).send({
            success: false,
            message: "Link the cafe product to this outlet before adding it to the cafe menu",
          });
        }

        const priceKeys = new Set(input.prices.map((p) => `${p.channel}:${p.serviceMode}`));
        if (priceKeys.size !== input.prices.length) {
          return reply.status(400).send({ success: false, message: "Duplicate channel/serviceMode price rows" });
        }

        const created = await fastify.prisma.$transaction(async (tx) => {
          if (input.isVeg !== undefined) {
            await tx.product.update({
              where: { id: input.productId },
              data: { isVeg: input.isVeg },
            });
          }
          // Nested creates under composite FKs reject organizationId/storeId — create children via createMany.
          const item = await tx.cafeMenuItem.create({
            data: {
              organizationId: auth.organizationId,
              storeId: input.storeId,
              menuCategoryId: input.menuCategoryId,
              productId: input.productId,
              displayName: input.displayName,
              description: input.description ?? null,
              sortOrder: input.sortOrder,
              isAvailable: input.isAvailable,
            },
          });

          await tx.cafeMenuItemPrice.createMany({
            data: input.prices.map((p) => ({
              organizationId: auth.organizationId,
              storeId: input.storeId,
              menuItemId: item.id,
              channel: p.channel,
              serviceMode: p.serviceMode,
              unitPrice: p.unitPrice.toFixed(2),
              packagingCharge: p.packagingCharge.toFixed(2),
              isActive: p.isActive,
            })),
          });

          if (input.variants.length) {
            await tx.cafeMenuItemVariant.createMany({
              data: input.variants.map((v, idx) => ({
                organizationId: auth.organizationId,
                storeId: input.storeId,
                menuItemId: item.id,
                name: v.name,
                priceDelta: v.priceDelta.toFixed(2),
                sortOrder: v.sortOrder || idx * 10,
                isDefault: v.isDefault,
                isActive: v.isActive,
              })),
            });
          }

          if (input.addons.length) {
            await tx.cafeMenuItemAddon.createMany({
              data: input.addons.map((a, idx) => ({
                organizationId: auth.organizationId,
                storeId: input.storeId,
                menuItemId: item.id,
                name: a.name,
                priceDelta: a.priceDelta.toFixed(2),
                maxQuantity: a.maxQuantity,
                sortOrder: a.sortOrder || idx * 10,
                isActive: a.isActive,
              })),
            });
          }

          const full = await tx.cafeMenuItem.findUniqueOrThrow({
            where: { id: item.id },
            include: {
              category: { select: { id: true, name: true } },
              product: {
                select: {
                  id: true,
                  sku: true,
                  name: true,
                  catalogKind: true,
                  isVeg: true,
                  taxRate: true,
                  baseUnit: true,
                  isActive: true,
                },
              },
              prices: true,
              variants: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
              addons: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
            },
          });

          await recordAudit(tx, request, {
            storeId: full.storeId,
            resource: "CAFE_MENU",
            action: "CREATE",
            entityType: "CafeMenuItem",
            entityId: full.id,
            summary: `Created cafe menu item ${full.displayName}`,
          });
          return full;
        });

        return reply.status(201).send({
          success: true,
          message: "Menu item created",
          data: serializeCafeMenuItem(created),
        });
      } catch (err: any) {
        if (isUniqueViolation(err)) {
          return reply.status(409).send({
            success: false,
            message: "This product is already on the cafe menu at this outlet",
          });
        }
        return handleCafeError(fastify, request, reply, err);
      }
    }
  );

  fastify.patch(
    "/items/update/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CAFE_MENU", "UPDATE")],
      schema: { tags: ["Cafe"], summary: "Update a cafe menu item and replace channel prices when provided" },
    },
    async (request, reply) => {
      try {
        const id = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!id) return reply.status(400).send({ success: false, message: "Invalid menu item ID" });
        const parsed = updateCafeMenuItemSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid menu item payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const existing = await fastify.prisma.cafeMenuItem.findFirst({
          where: { id, organizationId: auth.organizationId },
        });
        if (!existing) return reply.status(404).send({ success: false, message: "Menu item not found" });
        if (!auth.hasPermission("CAFE_MENU", "UPDATE", existing.storeId)) {
          return reply.status(403).send({ success: false, message: "Outlet access denied" });
        }
        await assertCafeEnabledStore(fastify.prisma, auth.organizationId, existing.storeId);

        if (parsed.data.menuCategoryId) {
          const cat = await fastify.prisma.cafeMenuCategory.findFirst({
            where: {
              id: parsed.data.menuCategoryId,
              organizationId: auth.organizationId,
              storeId: existing.storeId,
              isActive: true,
            },
          });
          if (!cat) return reply.status(404).send({ success: false, message: "Menu category not found" });
        }

        if (parsed.data.prices) {
          const priceKeys = new Set(parsed.data.prices.map((p) => `${p.channel}:${p.serviceMode}`));
          if (priceKeys.size !== parsed.data.prices.length) {
            return reply.status(400).send({ success: false, message: "Duplicate channel/serviceMode price rows" });
          }
        }

        const updated = await fastify.prisma.$transaction(async (tx) => {
          if (parsed.data.prices) {
            await tx.cafeMenuItemPrice.deleteMany({ where: { menuItemId: id } });
            await tx.cafeMenuItemPrice.createMany({
              data: parsed.data.prices.map((p) => ({
                organizationId: auth.organizationId,
                storeId: existing.storeId,
                menuItemId: id,
                channel: p.channel,
                serviceMode: p.serviceMode,
                unitPrice: p.unitPrice.toFixed(2),
                packagingCharge: p.packagingCharge.toFixed(2),
                isActive: p.isActive,
              })),
            });
          }

          if (parsed.data.variants) {
            await tx.cafeMenuItemVariant.deleteMany({ where: { menuItemId: id } });
            if (parsed.data.variants.length) {
              await tx.cafeMenuItemVariant.createMany({
                data: parsed.data.variants.map((v, idx) => ({
                  organizationId: auth.organizationId,
                  storeId: existing.storeId,
                  menuItemId: id,
                  name: v.name,
                  priceDelta: v.priceDelta.toFixed(2),
                  sortOrder: v.sortOrder || idx * 10,
                  isDefault: v.isDefault,
                  isActive: v.isActive,
                })),
              });
            }
          }

          if (parsed.data.addons) {
            await tx.cafeMenuItemAddon.deleteMany({ where: { menuItemId: id } });
            if (parsed.data.addons.length) {
              await tx.cafeMenuItemAddon.createMany({
                data: parsed.data.addons.map((a, idx) => ({
                  organizationId: auth.organizationId,
                  storeId: existing.storeId,
                  menuItemId: id,
                  name: a.name,
                  priceDelta: a.priceDelta.toFixed(2),
                  maxQuantity: a.maxQuantity,
                  sortOrder: a.sortOrder || idx * 10,
                  isActive: a.isActive,
                })),
              });
            }
          }

          if (parsed.data.isVeg !== undefined) {
            await tx.product.update({
              where: { id: existing.productId },
              data: { isVeg: parsed.data.isVeg },
            });
          }

          const item = await tx.cafeMenuItem.update({
            where: { id },
            data: {
              ...(parsed.data.menuCategoryId !== undefined ? { menuCategoryId: parsed.data.menuCategoryId } : {}),
              ...(parsed.data.displayName !== undefined ? { displayName: parsed.data.displayName } : {}),
              ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
              ...(parsed.data.sortOrder !== undefined ? { sortOrder: parsed.data.sortOrder } : {}),
              ...(parsed.data.isAvailable !== undefined ? { isAvailable: parsed.data.isAvailable } : {}),
            },
            include: {
              category: { select: { id: true, name: true } },
              product: {
                select: {
                  id: true,
                  sku: true,
                  name: true,
                  catalogKind: true,
                  isVeg: true,
                  taxRate: true,
                  baseUnit: true,
                  isActive: true,
                },
              },
              prices: { orderBy: [{ channel: "asc" }, { serviceMode: "asc" }] },
              variants: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
              addons: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
            },
          });

          await recordAudit(tx, request, {
            storeId: item.storeId,
            resource: "CAFE_MENU",
            action: "UPDATE",
            entityType: "CafeMenuItem",
            entityId: item.id,
            summary: `Updated cafe menu item ${item.displayName}`,
          });
          return item;
        });

        return reply.send({ success: true, message: "Menu item updated", data: serializeCafeMenuItem(updated) });
      } catch (err: any) {
        return handleCafeError(fastify, request, reply, err);
      }
    }
  );

  fastify.post(
    "/items/archive/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("CAFE_MENU", "ARCHIVE")],
      schema: { tags: ["Cafe"], summary: "Archive a cafe menu item" },
    },
    async (request, reply) => {
      try {
        const id = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!id) return reply.status(400).send({ success: false, message: "Invalid menu item ID" });
        const auth = request.auth!;
        const existing = await fastify.prisma.cafeMenuItem.findFirst({
          where: { id, organizationId: auth.organizationId },
        });
        if (!existing) return reply.status(404).send({ success: false, message: "Menu item not found" });
        if (!auth.hasPermission("CAFE_MENU", "ARCHIVE", existing.storeId)) {
          return reply.status(403).send({ success: false, message: "Outlet access denied" });
        }

        const archived = await fastify.prisma.$transaction(async (tx) => {
          const item = await tx.cafeMenuItem.update({
            where: { id },
            data: { isActive: false, isAvailable: false, archivedAt: new Date() },
            include: {
              category: { select: { id: true, name: true } },
              product: {
                select: { id: true, sku: true, name: true, taxRate: true, baseUnit: true, isActive: true },
              },
              prices: true,
            },
          });
          await recordAudit(tx, request, {
            storeId: item.storeId,
            resource: "CAFE_MENU",
            action: "ARCHIVE",
            entityType: "CafeMenuItem",
            entityId: item.id,
            summary: `Archived cafe menu item ${item.displayName}`,
          });
          return item;
        });

        return reply.send({ success: true, message: "Menu item archived", data: serializeCafeMenuItem(archived) });
      } catch (err: any) {
        return handleCafeError(fastify, request, reply, err);
      }
    }
  );
}

export default cafeMenuRoutes;
