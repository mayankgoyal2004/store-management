import { FastifyInstance } from "fastify";
import { Action, Prisma } from "../../../../generated/prisma/client.js";
import {
  balancesListQuerySchema,
  batchesListQuerySchema,
  ledgerExportQuerySchema,
  ledgerListQuerySchema,
} from "../../../schemas/admin/inventory/inventory.schema.js";
import {
  formatIsoDateUtc,
  getOutletCalendarDateStr,
} from "../../../services/inventory/businessDate.js";
import {
  COST_SCALE,
  QTY_SCALE,
  computeValueMoney2,
  formatScaledDecimal,
  prismaDecimalToScaled,
} from "../../../services/inventory/decimal.js";
import {
  getSellableQtyMilliInTx,
  reconcileOutletInventory,
} from "../../../services/inventory/stockService.js";
import { parsePositiveIntId } from "../../../utils/audit.js";

function csvEscape(value: unknown): string {
  const s = value === null || value === undefined ? "" : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

async function resolveScopedStoreIds(
  fastify: FastifyInstance,
  organizationId: number,
  action: Action,
  requestedStoreId: number | undefined,
  hasOrgPerm: boolean,
  allowedStoreIds: number[]
): Promise<{ ok: true; storeIds: number[] } | { ok: false; status: number; message: string }> {
  if (requestedStoreId !== undefined) {
    if (!hasOrgPerm && !allowedStoreIds.includes(requestedStoreId)) {
      return { ok: false, status: 403, message: "Access denied for the requested outlet" };
    }
    const store = await fastify.prisma.store.findFirst({
      where: { id: requestedStoreId, organizationId },
      select: { id: true },
    });
    if (!store) {
      return { ok: false, status: 404, message: "Outlet not found" };
    }
    return { ok: true, storeIds: [requestedStoreId] };
  }

  if (hasOrgPerm) {
    const stores = await fastify.prisma.store.findMany({
      where: { organizationId },
      select: { id: true },
    });
    return { ok: true, storeIds: stores.map((s) => s.id) };
  }

  return { ok: true, storeIds: allowedStoreIds };
}

async function inventoryReadRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/balances/read",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("STOCK", "READ")],
      schema: {
        tags: ["Inventory"],
        summary: "List outlet-scoped stock balances with canonical sellable & expired breakdown",
      },
    },
    async (request, reply) => {
      try {
        const parsed = balancesListQuerySchema.safeParse(request.query);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid query parameters",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const { storeId, productId, stockStatus, search, page, limit } = parsed.data;
        const scope = await resolveScopedStoreIds(
          fastify,
          auth.organizationId,
          "READ",
          storeId,
          auth.orgPermissions.has("STOCK:READ"),
          auth.authorizedStoreIdsFor("STOCK", "READ")
        );
        if (!scope.ok) {
          return reply.status(scope.status).send({ success: false, message: scope.message });
        }
        if (scope.storeIds.length === 0) {
          return reply.send({
            success: true,
            data: [],
            pagination: { page, limit, total: 0, totalPages: 1 },
          });
        }

        const now = new Date();
        const where: Prisma.StockBalanceWhereInput = {
          organizationId: auth.organizationId,
          storeId: { in: scope.storeIds },
          ...(productId ? { productId } : {}),
          ...(search
            ? {
                product: {
                  OR: [
                    { name: { contains: search, mode: "insensitive" } },
                    { sku: { contains: search, mode: "insensitive" } },
                    { barcode: { contains: search, mode: "insensitive" } },
                  ],
                },
              }
            : {}),
        };

        const rows = await fastify.prisma.stockBalance.findMany({
          where,
          include: {
            store: {
              select: {
                id: true,
                code: true,
                name: true,
                city: true,
                timezone: true,
                organization: { select: { timezone: true } },
              },
            },
            product: {
              select: {
                id: true,
                sku: true,
                barcode: true,
                name: true,
                baseUnit: true,
                isWeightBased: true,
                trackBatches: true,
                requiresExpiry: true,
                minStockLevel: true,
                isActive: true,
                storeProducts: {
                  where: { storeId: { in: scope.storeIds } },
                  select: { storeId: true, isAvailable: true, minStockLevelOverride: true },
                },
              },
            },
          },
          orderBy: [{ storeId: "asc" }, { productId: "asc" }],
        });

        // Compute canonical sellable & non-sellable breakdown using the exact allocation rule
        const enriched = await Promise.all(
          rows.map(async (b) => {
            const tz = b.store.timezone || b.store.organization.timezone || "Asia/Kolkata";
            const calDateStr = getOutletCalendarDateStr(now, tz);
            const onHandMilli = prismaDecimalToScaled(b.onHandQty, QTY_SCALE);
            const reservedMilli = prismaDecimalToScaled(b.reservedQty, QTY_SCALE);
            const avgCost4 = prismaDecimalToScaled(b.averageCost, COST_SCALE);

            const sellableMilli = await getSellableQtyMilliInTx(fastify.prisma, {
              storeId: b.storeId,
              productId: b.productId,
              trackBatches: b.product.trackBatches,
              onHandMilli,
              reservedMilli,
              outletCalendarDateStr: calDateStr,
            });

            let expiredMilli = 0n;
            let quarantinedMilli = 0n;
            let earliestActiveExpiryDate: string | null = null;
            let activeBatchCount = 0;
            const batchesPreview: Array<{
              batchNumber: string;
              remainingQty: number;
              expiryDate: string | null;
              status: string;
            }> = [];

            if (b.product.trackBatches) {
              const lots = await fastify.prisma.stockBatch.findMany({
                where: { storeId: b.storeId, productId: b.productId, remainingQty: { gt: 0 } },
                select: { batchNumber: true, status: true, expiryDate: true, remainingQty: true },
                orderBy: [{ expiryDate: "asc" }],
              });
              activeBatchCount = lots.length;
              for (const lot of lots) {
                const remMilli = prismaDecimalToScaled(lot.remainingQty, QTY_SCALE);
                const expStr = lot.expiryDate ? formatIsoDateUtc(lot.expiryDate) : null;
                if (batchesPreview.length < 3) {
                  batchesPreview.push({
                    batchNumber: lot.batchNumber,
                    remainingQty: Number(lot.remainingQty),
                    expiryDate: expStr,
                    status: lot.status,
                  });
                }
                if (lot.status === "QUARANTINED") {
                  quarantinedMilli += remMilli;
                } else if (lot.status === "ACTIVE" && expStr && expStr <= calDateStr) {
                  expiredMilli += remMilli;
                } else if (lot.status === "ACTIVE" && expStr && !earliestActiveExpiryDate) {
                  earliestActiveExpiryDate = expStr;
                }
              }
            }

            const spOverride = b.product.storeProducts.find((sp) => sp.storeId === b.storeId);
            const effectiveMinStock = Number(
              spOverride?.minStockLevelOverride ?? b.product.minStockLevel
            );
            const sellableNum = Number(formatScaledDecimal(sellableMilli, QTY_SCALE));
            const status =
              sellableMilli === 0n
                ? "OUT_OF_STOCK"
                : sellableNum <= effectiveMinStock
                ? "LOW_STOCK"
                : "IN_STOCK";

            return {
              id: String(b.id),
              storeId: String(b.storeId),
              storeCode: b.store.code,
              storeName: b.store.name,
              productId: String(b.productId),
              sku: b.product.sku,
              barcode: b.product.barcode,
              productName: b.product.name,
              baseUnit: b.product.baseUnit,
              isWeightBased: b.product.isWeightBased,
              trackBatches: b.product.trackBatches,
              requiresExpiry: b.product.requiresExpiry,
              isActiveProduct: b.product.isActive,
              isAvailableAtStore: spOverride ? spOverride.isAvailable : true,
              outletCalendarDate: calDateStr,
              onHandQty: Number(b.onHandQty),
              reservedQty: Number(b.reservedQty),
              sellableQty: sellableNum,
              expiredQty: Number(formatScaledDecimal(expiredMilli, QTY_SCALE)),
              quarantinedQty: Number(formatScaledDecimal(quarantinedMilli, QTY_SCALE)),
              averageCost: Number(b.averageCost),
              valuation: Number(computeValueMoney2(onHandMilli, avgCost4)),
              effectiveMinStockLevel: effectiveMinStock,
              earliestActiveExpiryDate,
              activeBatchCount,
              batchesPreview,
              stockStatus: status,
              lastMovementAt: b.lastMovementAt ? b.lastMovementAt.toISOString() : null,
            };
          })
        );

        const filtered =
          stockStatus === "ALL"
            ? enriched
            : enriched.filter((r) => r.stockStatus === stockStatus);

        const total = filtered.length;
        const start = (page - 1) * limit;
        const paged = filtered.slice(start, start + limit);

        return reply.send({
          success: true,
          data: paged,
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/inventory/balances/read failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while loading stock balances.",
        });
      }
    }
  );

  fastify.get(
    "/batches/read",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("STOCK", "READ")],
      schema: {
        tags: ["Inventory"],
        summary: "List outlet-scoped stock batches with expiry classification",
      },
    },
    async (request, reply) => {
      try {
        const parsed = batchesListQuerySchema.safeParse(request.query);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid query parameters",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const { storeId, productId, status, expiryStatus, expiryWindowDays, search, page, limit } =
          parsed.data;

        const scope = await resolveScopedStoreIds(
          fastify,
          auth.organizationId,
          "READ",
          storeId,
          auth.orgPermissions.has("STOCK:READ"),
          auth.authorizedStoreIdsFor("STOCK", "READ")
        );
        if (!scope.ok) {
          return reply.status(scope.status).send({ success: false, message: scope.message });
        }
        if (scope.storeIds.length === 0) {
          return reply.send({
            success: true,
            data: [],
            pagination: { page, limit, total: 0, totalPages: 1 },
          });
        }

        const where: Prisma.StockBatchWhereInput = {
          organizationId: auth.organizationId,
          storeId: { in: scope.storeIds },
          ...(productId ? { productId } : {}),
          ...(status ? { status } : {}),
          ...(search
            ? {
                OR: [
                  { batchNumber: { contains: search, mode: "insensitive" } },
                  { product: { name: { contains: search, mode: "insensitive" } } },
                  { product: { sku: { contains: search, mode: "insensitive" } } },
                ],
              }
            : {}),
        };

        const rows = await fastify.prisma.stockBatch.findMany({
          where,
          include: {
            store: {
              select: {
                id: true,
                code: true,
                name: true,
                timezone: true,
                organization: { select: { timezone: true } },
              },
            },
            product: {
              select: { id: true, sku: true, name: true, baseUnit: true, requiresExpiry: true },
            },
          },
          orderBy: [{ expiryDate: "asc" }, { receivedAt: "asc" }, { id: "asc" }],
        });

        const now = new Date();
        const mapped = rows.map((b) => {
          const tz = b.store.timezone || b.store.organization.timezone || "Asia/Kolkata";
          const calDateStr = getOutletCalendarDateStr(now, tz);
          const calMs = Date.parse(`${calDateStr}T00:00:00.000Z`);
          const expStr = b.expiryDate ? formatIsoDateUtc(b.expiryDate) : null;
          const daysUntilExpiry = expStr
            ? Math.round((Date.parse(`${expStr}T00:00:00.000Z`) - calMs) / 86400000)
            : null;
          const isExpired = expStr !== null && expStr <= calDateStr;
          const batchExpiryHealth = isExpired
            ? "EXPIRED"
            : daysUntilExpiry !== null && daysUntilExpiry <= expiryWindowDays
            ? "EXPIRING_SOON"
            : "HEALTHY";

          return {
            id: String(b.id),
            storeId: String(b.storeId),
            storeCode: b.store.code,
            storeName: b.store.name,
            productId: String(b.productId),
            sku: b.product.sku,
            productName: b.product.name,
            baseUnit: b.product.baseUnit,
            batchNumber: b.batchNumber,
            mfgDate: b.mfgDate ? formatIsoDateUtc(b.mfgDate) : null,
            expiryDate: expStr,
            bestBeforeDate: b.bestBeforeDate ? formatIsoDateUtc(b.bestBeforeDate) : null,
            receivedQty: Number(b.receivedQty),
            remainingQty: Number(b.remainingQty),
            costPrice: Number(b.costPrice),
            status: b.status,
            quarantineReason: b.quarantineReason,
            isExpired,
            daysUntilExpiry,
            expiryHealth: batchExpiryHealth,
            isSellableToday:
              b.status === "ACTIVE" && Number(b.remainingQty) > 0 && !isExpired,
            receivedAt: b.receivedAt.toISOString(),
          };
        });

        const filtered =
          expiryStatus === "ALL"
            ? mapped
            : mapped.filter((r) => r.expiryHealth === expiryStatus);

        const total = filtered.length;
        const start = (page - 1) * limit;
        return reply.send({
          success: true,
          data: filtered.slice(start, start + limit),
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/inventory/batches/read failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while loading stock batches.",
        });
      }
    }
  );

  fastify.get(
    "/ledger/read",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("STOCK", "READ")],
      schema: {
        tags: ["Inventory"],
        summary: "Read append-only outlet stock movement ledger",
      },
    },
    async (request, reply) => {
      try {
        const parsed = ledgerListQuerySchema.safeParse(request.query);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid query parameters",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const {
          storeId,
          productId,
          batchId,
          movementType,
          businessDateFrom,
          businessDateTo,
          search,
          page,
          limit,
        } = parsed.data;

        const scope = await resolveScopedStoreIds(
          fastify,
          auth.organizationId,
          "READ",
          storeId,
          auth.orgPermissions.has("STOCK:READ"),
          auth.authorizedStoreIdsFor("STOCK", "READ")
        );
        if (!scope.ok) {
          return reply.status(scope.status).send({ success: false, message: scope.message });
        }
        if (scope.storeIds.length === 0) {
          return reply.send({
            success: true,
            data: [],
            pagination: { page, limit, total: 0, totalPages: 1 },
          });
        }

        const where: Prisma.StockMovementWhereInput = {
          organizationId: auth.organizationId,
          storeId: { in: scope.storeIds },
          ...(productId ? { productId } : {}),
          ...(batchId ? { batchId } : {}),
          ...(movementType ? { movementType } : {}),
          ...((businessDateFrom || businessDateTo)
            ? {
                businessDate: {
                  ...(businessDateFrom
                    ? { gte: new Date(`${businessDateFrom}T00:00:00.000Z`) }
                    : {}),
                  ...(businessDateTo
                    ? { lte: new Date(`${businessDateTo}T00:00:00.000Z`) }
                    : {}),
                },
              }
            : {}),
          ...(search
            ? {
                OR: [
                  { reason: { contains: search, mode: "insensitive" } },
                  { referenceNo: { contains: search, mode: "insensitive" } },
                  { actorName: { contains: search, mode: "insensitive" } },
                  { product: { sku: { contains: search, mode: "insensitive" } } },
                  { product: { name: { contains: search, mode: "insensitive" } } },
                ],
              }
            : {}),
        };

        const [total, rows] = await Promise.all([
          fastify.prisma.stockMovement.count({ where }),
          fastify.prisma.stockMovement.findMany({
            where,
            include: {
              store: { select: { id: true, code: true, name: true } },
              product: { select: { id: true, sku: true, name: true, baseUnit: true } },
              batch: { select: { id: true, batchNumber: true, expiryDate: true } },
            },
            orderBy: [{ id: "desc" }],
            skip: (page - 1) * limit,
            take: limit,
          }),
        ]);

        return reply.send({
          success: true,
          data: rows.map((m) => ({
            id: String(m.id),
            storeId: String(m.storeId),
            storeCode: m.store.code,
            storeName: m.store.name,
            productId: String(m.productId),
            sku: m.product.sku,
            productName: m.product.name,
            baseUnit: m.product.baseUnit,
            batchId: m.batchId ? String(m.batchId) : null,
            batchNumber: m.batch?.batchNumber ?? null,
            movementType: m.movementType,
            previousQty: Number(m.previousQty),
            movementQty: Number(m.movementQty),
            updatedQty: Number(m.updatedQty),
            batchPreviousQty: m.batchPreviousQty !== null ? Number(m.batchPreviousQty) : null,
            batchUpdatedQty: m.batchUpdatedQty !== null ? Number(m.batchUpdatedQty) : null,
            unitCost: Number(m.unitCost),
            reason: m.reason,
            referenceType: m.referenceType,
            referenceId: m.referenceId,
            referenceNo: m.referenceNo,
            actorAdminId: String(m.actorAdminId),
            actorName: m.actorName,
            occurredAt: m.occurredAt.toISOString(),
            businessDate: formatIsoDateUtc(m.businessDate),
          })),
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/inventory/ledger/read failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while loading stock ledger.",
        });
      }
    }
  );

  fastify.get(
    "/ledger/export",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("STOCK", "EXPORT")],
      schema: {
        tags: ["Inventory"],
        summary: "Export filtered outlet-scoped stock movement ledger",
      },
    },
    async (request, reply) => {
      try {
        const parsed = ledgerExportQuerySchema.safeParse(request.query);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid query parameters",
          });
        }

        const auth = request.auth!;
        const {
          storeId,
          productId,
          batchId,
          movementType,
          businessDateFrom,
          businessDateTo,
          search,
          format,
        } = parsed.data;

        const scope = await resolveScopedStoreIds(
          fastify,
          auth.organizationId,
          "EXPORT",
          storeId,
          auth.orgPermissions.has("STOCK:EXPORT"),
          auth.authorizedStoreIdsFor("STOCK", "EXPORT")
        );
        if (!scope.ok) {
          return reply.status(scope.status).send({ success: false, message: scope.message });
        }

        const rows =
          scope.storeIds.length === 0
            ? []
            : await fastify.prisma.stockMovement.findMany({
                where: {
                  organizationId: auth.organizationId,
                  storeId: { in: scope.storeIds },
                  ...(productId ? { productId } : {}),
                  ...(batchId ? { batchId } : {}),
                  ...(movementType ? { movementType } : {}),
                  ...((businessDateFrom || businessDateTo)
                    ? {
                        businessDate: {
                          ...(businessDateFrom
                            ? { gte: new Date(`${businessDateFrom}T00:00:00.000Z`) }
                            : {}),
                          ...(businessDateTo
                            ? { lte: new Date(`${businessDateTo}T00:00:00.000Z`) }
                            : {}),
                        },
                      }
                    : {}),
                  ...(search
                    ? {
                        OR: [
                          { reason: { contains: search, mode: "insensitive" } },
                          { referenceNo: { contains: search, mode: "insensitive" } },
                          { actorName: { contains: search, mode: "insensitive" } },
                          { product: { sku: { contains: search, mode: "insensitive" } } },
                        ],
                      }
                    : {}),
                },
                include: {
                  store: { select: { code: true } },
                  product: { select: { sku: true, name: true } },
                  batch: { select: { batchNumber: true } },
                },
                orderBy: [{ id: "desc" }],
                take: 5000,
              });

        if (format === "json") {
          return reply.send({
            success: true,
            data: rows.map((m) => ({
              id: String(m.id),
              businessDate: formatIsoDateUtc(m.businessDate),
              occurredAt: m.occurredAt.toISOString(),
              storeCode: m.store.code,
              sku: m.product.sku,
              productName: m.product.name,
              batchNumber: m.batch?.batchNumber ?? null,
              movementType: m.movementType,
              previousQty: Number(m.previousQty),
              movementQty: Number(m.movementQty),
              updatedQty: Number(m.updatedQty),
              unitCost: Number(m.unitCost),
              referenceNo: m.referenceNo,
              reason: m.reason,
              actorName: m.actorName,
            })),
          });
        }

        const header = [
          "Movement ID",
          "Business Date",
          "Occurred At UTC",
          "Outlet",
          "SKU",
          "Product",
          "Batch",
          "Type",
          "Previous Qty",
          "Delta Qty",
          "Updated Qty",
          "Unit Cost",
          "Reference",
          "Reason",
          "Actor",
        ].join(",");

        const csvLines = rows.map((m) =>
          [
            m.id,
            formatIsoDateUtc(m.businessDate),
            m.occurredAt.toISOString(),
            m.store.code,
            m.product.sku,
            m.product.name,
            m.batch?.batchNumber ?? "",
            m.movementType,
            m.previousQty,
            m.movementQty,
            m.updatedQty,
            m.unitCost,
            m.referenceNo ?? "",
            m.reason,
            m.actorName,
          ]
            .map(csvEscape)
            .join(",")
        );

        reply.header("Content-Type", "text/csv; charset=utf-8");
        reply.header(
          "Content-Disposition",
          'attachment; filename="freshmart-stock-ledger.csv"'
        );
        return reply.send([header, ...csvLines].join("\n"));
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/inventory/ledger/export failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while exporting stock ledger.",
        });
      }
    }
  );

  fastify.get(
    "/reconcile/read/:storeId",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("STOCK", "READ", (req) =>
          parsePositiveIntId((req.params as { storeId?: unknown }).storeId)
        ),
      ],
      schema: {
        tags: ["Inventory"],
        summary: "Verify balance, movement ledger, and batch conservation for an outlet",
      },
    },
    async (request, reply) => {
      try {
        const storeId = parsePositiveIntId((request.params as { storeId?: unknown }).storeId);
        if (!storeId) {
          return reply.status(400).send({ success: false, message: "Invalid outlet ID" });
        }

        const auth = request.auth!;
        const store = await fastify.prisma.store.findFirst({
          where: { id: storeId, organizationId: auth.organizationId },
          select: { id: true },
        });
        if (!store) {
          return reply.status(404).send({ success: false, message: "Outlet not found" });
        }

        const result = await reconcileOutletInventory(
          fastify.prisma,
          auth.organizationId,
          storeId
        );
        return reply.send({ success: true, data: result });
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/inventory/reconcile/read/:storeId failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while reconciling outlet inventory.",
        });
      }
    }
  );
}

export default inventoryReadRoutes;
