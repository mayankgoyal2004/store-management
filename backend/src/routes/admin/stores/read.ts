import { FastifyInstance } from "fastify";
import { Prisma } from "../../../../generated/prisma/client.js";
import {
  parseStoreIdParam,
  storeIdParamSchema,
  storeListQuerySchema,
} from "../../../schemas/admin/stores/stores.schema.js";

export function serializeStore(store: {
  id: number;
  organizationId: number;
  code: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  email: string | null;
  gstin: string | null;
  timezone: string | null;
  businessDayCutoffMinute: number | null;
  is24x7: boolean;
  groceryEnabled: boolean;
  cafeEnabled: boolean;
  openedAt: Date | null;
  isActive: boolean;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: String(store.id),
    organizationId: String(store.organizationId),
    code: store.code,
    name: store.name,
    city: store.city,
    address: store.address,
    phone: store.phone,
    email: store.email,
    gstin: store.gstin,
    timezone: store.timezone,
    businessDayCutoffMinute: store.businessDayCutoffMinute,
    is24x7: store.is24x7,
    groceryEnabled: store.groceryEnabled,
    cafeEnabled: store.cafeEnabled,
    openedAt: store.openedAt ? store.openedAt.toISOString() : null,
    isActive: store.isActive,
    archivedAt: store.archivedAt ? store.archivedAt.toISOString() : null,
    createdAt: store.createdAt.toISOString(),
    updatedAt: store.updatedAt.toISOString(),
  };
}

async function storeReadRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("STORE", "READ")],
      schema: {
        tags: ["Stores"],
        summary: "List outlets authorized for the authenticated caller",
      },
    },
    async (request, reply) => {
      try {
        const parsed = storeListQuerySchema.safeParse(request.query);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid query parameters",
          });
        }

        const auth = request.auth!;
        const { search, city, isActive, page, limit } = parsed.data;
        const hasOrgRead = auth.orgPermissions.has("STORE:READ");
        const allowedIds = auth.authorizedStoreIdsFor("STORE", "READ");

        const where: Prisma.StoreWhereInput = {
          organizationId: auth.organizationId,
          ...(hasOrgRead ? {} : { id: { in: allowedIds } }),
          ...(city ? { city: { contains: city, mode: "insensitive" } } : {}),
          ...(isActive !== undefined ? { isActive: isActive === "true" } : {}),
          ...(search
            ? {
                OR: [
                  { name: { contains: search, mode: "insensitive" } },
                  { code: { contains: search, mode: "insensitive" } },
                  { city: { contains: search, mode: "insensitive" } },
                ],
              }
            : {}),
        };

        const [total, stores] = await Promise.all([
          fastify.prisma.store.count({ where }),
          fastify.prisma.store.findMany({
            where,
            orderBy: [{ isActive: "desc" }, { id: "asc" }],
            skip: (page - 1) * limit,
            take: limit,
          }),
        ]);

        return reply.send({
          success: true,
          data: stores.map(serializeStore),
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/stores/read failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while fetching stores.",
        });
      }
    }
  );

  fastify.get(
    "/:id",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("STORE", "READ", (req) =>
          parseStoreIdParam((req.params as { id?: unknown }).id)
        ),
      ],
      schema: {
        tags: ["Stores"],
        summary: "Get single outlet detail if authorized",
        params: {
          type: "object",
          required: ["id"],
          properties: {
            id: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const parsed = storeIdParamSchema.safeParse(request.params);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid outlet ID",
          });
        }

        const auth = request.auth!;
        const store = await fastify.prisma.store.findFirst({
          where: {
            id: parsed.data.id,
            organizationId: auth.organizationId,
          },
        });

        if (!store) {
          return reply.status(404).send({
            success: false,
            message: "Outlet not found",
          });
        }

        return reply.send({
          success: true,
          data: serializeStore(store),
        });
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/stores/read/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while fetching outlet details.",
        });
      }
    }
  );
}

export default storeReadRoutes;
