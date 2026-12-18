import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { createCafeSaleSchema } from "../../../schemas/admin/cafe/cafe.schema.js";
import { parseStoreIdParam } from "../../../schemas/admin/stores/stores.schema.js";
import { CafeServiceError, createCafeCounterSale } from "../../../services/cafe/cafeService.js";
import { PosServiceError } from "../../../services/pos/posService.js";

function getIdempotencyKey(request: FastifyRequest): string | null {
  const raw = request.headers["idempotency-key"];
  const val = Array.isArray(raw) ? raw[0] : raw;
  return typeof val === "string" && val.trim().length >= 8 ? val.trim() : null;
}

function handleError(fastify: FastifyInstance, request: FastifyRequest, reply: FastifyReply, err: any) {
  if (err instanceof CafeServiceError || err instanceof PosServiceError) {
    return reply.status(err.statusCode).send({ success: false, code: err.code, message: err.message });
  }
  fastify.adminLogger.error(`Cafe sales route error: ${err?.message}`, { requestId: request.id });
  return reply.status(500).send({ success: false, message: "Server error processing cafe sale" });
}

async function cafeSalesRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/sales/create",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("SALE", "CREATE", (req) =>
          parseStoreIdParam((req.body as { storeId?: unknown })?.storeId)
        ),
      ],
      schema: {
        tags: ["Cafe", "Sales"],
        summary: "Counter cafe checkout using menu channel prices (stock via linked products)",
      },
    },
    async (request, reply) => {
      try {
        const parsed = createCafeSaleSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid cafe sale payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }
        const idempotencyKey = getIdempotencyKey(request);
        if (!idempotencyKey) {
          return reply.status(400).send({
            success: false,
            message: "Idempotency-Key header is required (min 8 characters)",
          });
        }

        const result = await createCafeCounterSale(fastify.prisma, request, {
          ...parsed.data,
          idempotencyKey,
        });

        const body =
          result.body && typeof result.body === "object"
            ? {
                ...result.body,
                message:
                  result.replayed
                    ? (result.body as { message?: string }).message
                    : "Cafe sale completed",
              }
            : result.body;

        return reply.status(result.statusCode).send(body);
      } catch (err: any) {
        return handleError(fastify, request, reply, err);
      }
    }
  );
}

export default cafeSalesRoutes;
