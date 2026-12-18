import { FastifyInstance } from "fastify";
import { Action } from "../../../../generated/prisma/client.js";
import {
  extractIdempotencyKey,
  postOpeningStockSchema,
  postStockMovementsSchema,
  updateBatchStatusSchema,
} from "../../../schemas/admin/inventory/inventory.schema.js";
import { InventoryHttpError } from "../../../services/inventory/idempotency.js";
import {
  postOpeningStock,
  postStockMovements,
  updateBatchStatus,
} from "../../../services/inventory/stockService.js";
import { parsePositiveIntId } from "../../../utils/audit.js";

function requiredActionForMovementType(
  movementType: "STOCK_IN" | "STOCK_OUT" | "ADJUSTMENT" | "DAMAGED" | "EXPIRED" | "MISSING"
): Action {
  if (movementType === "STOCK_IN") return "CREATE";
  if (movementType === "STOCK_OUT") return "UPDATE";
  // ADJUSTMENT, DAMAGED, EXPIRED, MISSING require STOCK:APPROVE under pilot policy
  return "APPROVE";
}

async function inventoryWriteRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/opening/create/:storeId",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("STOCK", "CREATE", (req) =>
          parsePositiveIntId((req.params as { storeId?: unknown }).storeId)
        ),
      ],
      schema: {
        tags: ["Inventory"],
        summary: "Post idempotent opening stock for an outlet (once per outlet/SKU)",
      },
    },
    async (request, reply) => {
      try {
        const storeId = parsePositiveIntId((request.params as { storeId?: unknown }).storeId);
        if (!storeId) {
          return reply.status(400).send({ success: false, message: "Invalid outlet ID" });
        }

        const idempotencyKey = extractIdempotencyKey(request);
        if (!idempotencyKey) {
          return reply.status(400).send({
            success: false,
            code: "IDEMPOTENCY_KEY_REQUIRED",
            message: "Idempotency-Key header (1-128 chars) is required for stock postings",
          });
        }

        const parsed = postOpeningStockSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid opening stock payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const result = await postOpeningStock(fastify.prisma, request, {
          organizationId: auth.organizationId,
          storeId,
          actorAdminId: auth.adminId,
          actorName: auth.name,
          idempotencyKey,
          reason: parsed.data.reason,
          referenceNo: parsed.data.referenceNo,
          lines: parsed.data.lines,
        });

        return reply.status(result.statusCode).send(result.body);
      } catch (error: any) {
        if (error instanceof InventoryHttpError) {
          return reply.status(error.statusCode).send({
            success: false,
            code: error.code,
            message: error.message,
            ...(error.details ? { details: error.details } : {}),
          });
        }
        fastify.adminLogger.error(
          `POST /admin/inventory/opening/create/:storeId failed: ${error?.message}`,
          { requestId: request.id }
        );
        return reply.status(500).send({
          success: false,
          message: "Server error while posting opening stock.",
        });
      }
    }
  );

  fastify.post(
    "/movements/create/:storeId",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("STOCK", "READ", (req) =>
          parsePositiveIntId((req.params as { storeId?: unknown }).storeId)
        ),
      ],
      schema: {
        tags: ["Inventory"],
        summary: "Post stock inflow, outflow, write-off, or count adjustment (idempotent)",
      },
    },
    async (request, reply) => {
      try {
        const storeId = parsePositiveIntId((request.params as { storeId?: unknown }).storeId);
        if (!storeId) {
          return reply.status(400).send({ success: false, message: "Invalid outlet ID" });
        }

        const parsed = postStockMovementsSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid stock movement payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        // Authorize exact movement action BEFORE claiming idempotency or inspecting stock
        const auth = request.auth!;
        const requiredActions = new Set<Action>(
          parsed.data.lines.map((l) => requiredActionForMovementType(l.movementType))
        );
        for (const action of requiredActions) {
          if (!auth.hasPermission("STOCK", action, storeId)) {
            return reply.status(403).send({
              success: false,
              code: "FORBIDDEN",
              message: `Permission STOCK:${action} required for this stock operation at outlet ${storeId}`,
            });
          }
        }

        const idempotencyKey = extractIdempotencyKey(request);
        if (!idempotencyKey) {
          return reply.status(400).send({
            success: false,
            code: "IDEMPOTENCY_KEY_REQUIRED",
            message: "Idempotency-Key header (1-128 chars) is required for stock postings",
          });
        }

        const result = await postStockMovements(fastify.prisma, request, {
          organizationId: auth.organizationId,
          storeId,
          actorAdminId: auth.adminId,
          actorName: auth.name,
          idempotencyKey,
          reason: parsed.data.reason,
          referenceNo: parsed.data.referenceNo,
          lines: parsed.data.lines,
        });

        return reply.status(result.statusCode).send(result.body);
      } catch (error: any) {
        if (error instanceof InventoryHttpError) {
          return reply.status(error.statusCode).send({
            success: false,
            code: error.code,
            message: error.message,
            ...(error.details ? { details: error.details } : {}),
          });
        }
        fastify.adminLogger.error(
          `POST /admin/inventory/movements/create/:storeId failed: ${error?.message}`,
          { requestId: request.id }
        );
        return reply.status(500).send({
          success: false,
          message: "Server error while posting stock movements.",
        });
      }
    }
  );

  fastify.patch(
    "/batches/update/:storeId/:batchId",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("STOCK", "UPDATE", (req) =>
          parsePositiveIntId((req.params as { storeId?: unknown }).storeId)
        ),
      ],
      schema: {
        tags: ["Inventory"],
        summary: "Quarantine or release an outlet stock batch (idempotent)",
      },
    },
    async (request, reply) => {
      try {
        const params = request.params as { storeId?: unknown; batchId?: unknown };
        const storeId = parsePositiveIntId(params.storeId);
        const batchId = parsePositiveIntId(params.batchId);
        if (!storeId || !batchId) {
          return reply.status(400).send({
            success: false,
            message: "Invalid outlet ID or batch ID",
          });
        }

        const idempotencyKey = extractIdempotencyKey(request);
        if (!idempotencyKey) {
          return reply.status(400).send({
            success: false,
            code: "IDEMPOTENCY_KEY_REQUIRED",
            message: "Idempotency-Key header (1-128 chars) is required",
          });
        }

        const parsed = updateBatchStatusSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid batch status payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const result = await updateBatchStatus(fastify.prisma, request, {
          organizationId: auth.organizationId,
          storeId,
          batchId,
          actorAdminId: auth.adminId,
          idempotencyKey,
          status: parsed.data.status,
          quarantineReason: parsed.data.quarantineReason,
        });

        return reply.status(result.statusCode).send(result.body);
      } catch (error: any) {
        if (error instanceof InventoryHttpError) {
          return reply.status(error.statusCode).send({
            success: false,
            code: error.code,
            message: error.message,
          });
        }
        fastify.adminLogger.error(
          `PATCH /admin/inventory/batches/update/:storeId/:batchId failed: ${error?.message}`,
          { requestId: request.id }
        );
        return reply.status(500).send({
          success: false,
          message: "Server error while updating batch status.",
        });
      }
    }
  );
}

export default inventoryWriteRoutes;
