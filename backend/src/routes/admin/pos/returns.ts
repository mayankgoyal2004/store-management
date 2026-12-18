import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Prisma } from "../../../../generated/prisma/client.js";
import {
  createReturnSchema,
  posReturnListQuerySchema,
} from "../../../schemas/admin/pos/pos.schema.js";
import { parsePositiveIntId } from "../../../utils/audit.js";
import {
  PosServiceError,
  createPosReturn,
  serializeSalesReturn,
} from "../../../services/pos/posService.js";

function handlePosError(fastify: FastifyInstance, request: FastifyRequest, reply: FastifyReply, err: any) {
  if (err instanceof PosServiceError) {
    return reply.status(err.statusCode).send({ success: false, code: err.code, message: err.message });
  }
  if (err?.statusCode && err?.code) {
    return reply.status(err.statusCode).send({ success: false, code: err.code, message: err.message });
  }
  fastify.adminLogger.error(`POS returns route error: ${err?.message}`, { requestId: request.id });
  return reply.status(500).send({ success: false, message: "Server error processing sales return" });
}

function getIdempotencyKey(request: FastifyRequest): string | null {
  const raw = request.headers["idempotency-key"];
  const val = Array.isArray(raw) ? raw[0] : raw;
  return typeof val === "string" && val.trim().length >= 8 ? val.trim() : null;
}

async function posReturnsRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/read",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("RETURN", "READ")],
      schema: { tags: ["POS", "Returns"], summary: "List linked customer returns scoped by authorized outlets" },
    },
    async (request, reply) => {
      const parsed = posReturnListQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.status(400).send({ success: false, message: "Invalid query parameters" });
      }
      const auth = request.auth!;
      const { storeId, originalSaleId, search, page, limit } = parsed.data;
      const allowedStoreIds = auth.authorizedStoreIdsFor("RETURN", "READ").filter((id): id is number => id !== null);

      if (storeId !== undefined && !allowedStoreIds.includes(storeId)) {
        return reply.status(403).send({ success: false, message: "Outlet access denied" });
      }

      const where: Prisma.SalesReturnWhereInput = {
        organizationId: auth.organizationId,
        storeId: storeId !== undefined ? storeId : { in: allowedStoreIds },
        ...(originalSaleId !== undefined ? { originalSaleId: BigInt(originalSaleId) } : {}),
        ...(search
          ? {
              OR: [
                { documentNo: { contains: search, mode: "insensitive" } },
                { reason: { contains: search, mode: "insensitive" } },
                { originalSale: { documentNo: { contains: search, mode: "insensitive" } } },
              ],
            }
          : {}),
      };

      const [total, items] = await Promise.all([
        fastify.prisma.salesReturn.count({ where }),
        fastify.prisma.salesReturn.findMany({
          where,
          include: {
            store: { select: { id: true, code: true, name: true } },
            originalSale: { select: { documentNo: true } },
            processedBy: { select: { name: true } },
            items: { include: { product: { select: { name: true } } } },
            payments: true,
          },
          orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * limit,
          take: limit,
        }),
      ]);

      return reply.send({
        success: true,
        data: items.map(serializeSalesReturn),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    }
  );

  fastify.post(
    "/create/:storeId",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("RETURN", "APPROVE", (req) =>
          parsePositiveIntId((req.params as { storeId?: unknown }).storeId)
        ),
      ],
      schema: { tags: ["POS", "Returns"], summary: "Process a linked customer return with restock/disposal & refund" },
    },
    async (request, reply) => {
      try {
        const storeId = parsePositiveIntId((request.params as { storeId?: unknown }).storeId)!;
        const idempotencyKey = getIdempotencyKey(request);
        if (!idempotencyKey) {
          return reply.status(400).send({ success: false, message: "Idempotency-Key header is required" });
        }
        const parsed = createReturnSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid return payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }
        const result = await createPosReturn(fastify.prisma, request, {
          storeId,
          registerSessionId: parsed.data.registerSessionId,
          originalSaleId: parsed.data.originalSaleId,
          reason: parsed.data.reason,
          items: parsed.data.items,
          refundMethod: parsed.data.refundMethod,
          referenceNo: parsed.data.referenceNo,
          idempotencyKey,
        });
        return reply.status(result.statusCode).send(result.body);
      } catch (err: any) {
        return handlePosError(fastify, request, reply, err);
      }
    }
  );
}

export default posReturnsRoutes;
