import {
  Prisma,
  PrismaClient,
  ProductUnit,
  StockBatchStatus,
  StockMovementType,
  StockReferenceType,
} from "../../../generated/prisma/client.js";
import { FastifyRequest } from "fastify";
import { recordAudit } from "../../utils/audit.js";
import {
  formatIsoDateUtc,
  getOutletBusinessDate,
  getOutletCalendarDate,
  getOutletCalendarDateStr,
  parseIsoDateOnly,
} from "./businessDate.js";
import {
  COST_SCALE,
  QTY_SCALE,
  blendWeightedCost4,
  computeValueMoney2,
  formatScaledDecimal,
  parseScaledDecimal,
  prismaDecimalToScaled,
  roundHalfUpDiv,
  validateProductQuantityScale,
} from "./decimal.js";
import {
  InventoryHttpError,
  claimIdempotencyInTx,
  computeRequestFingerprint,
  finalizeIdempotencyInTx,
} from "./idempotency.js";

export interface LockedProductRow {
  id: number;
  sku: string;
  name: string;
  baseUnit: ProductUnit;
  isWeightBased: boolean;
  trackBatches: boolean;
  requiresExpiry: boolean;
  purchasePrice: Prisma.Decimal;
  isActive: boolean;
}

export interface LockedBalanceRow {
  id: number;
  productId: number;
  onHandQty: Prisma.Decimal;
  reservedQty: Prisma.Decimal;
  averageCost: Prisma.Decimal;
  version: number;
}

export interface LockedBatchRow {
  id: number;
  productId: number;
  batchNumber: string;
  mfgDate: Date | null;
  expiryDate: Date | null;
  bestBeforeDate: Date | null;
  receivedQty: Prisma.Decimal;
  remainingQty: Prisma.Decimal;
  costPrice: Prisma.Decimal;
  status: StockBatchStatus;
  quarantineReason: string | null;
  receivedAt: Date;
}

export interface StoreTimeContext {
  store: {
    id: number;
    code: string;
    name: string;
    organizationId: number;
    isActive: boolean;
    timeZone: string;
    cutoffMinute: number;
  };
  occurredAt: Date;
  outletCalendarDate: Date;
  outletCalendarDateStr: string;
  businessDate: Date;
}

export interface OpeningLineInput {
  productId: number;
  quantity: number | string;
  unitCost?: number | string | null;
  batchNumber?: string | null;
  mfgDate?: string | null;
  expiryDate?: string | null;
  bestBeforeDate?: string | null;
}

export interface MovementLineInput {
  productId: number;
  movementType:
    | "STOCK_IN"
    | "STOCK_OUT"
    | "ADJUSTMENT"
    | "DAMAGED"
    | "EXPIRED"
    | "MISSING";
  /** Positive magnitude; for ADJUSTMENT use `direction` ("IN" | "OUT"). */
  quantity: number | string;
  direction?: "IN" | "OUT" | null;
  unitCost?: number | string | null;
  batchId?: number | null;
  batchNumber?: string | null;
  mfgDate?: string | null;
  expiryDate?: string | null;
  bestBeforeDate?: string | null;
  reason?: string | null;
}

function normalizeBatchNumber(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = raw.trim().toUpperCase();
  return trimmed.length > 0 ? trimmed : null;
}

function dateOrNull(raw: string | null | undefined): Date | null {
  if (!raw) return null;
  return parseIsoDateOnly(raw);
}

function datesEqual(a: Date | null | undefined, b: Date | null | undefined): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return formatIsoDateUtc(a) === formatIsoDateUtc(b);
}

export async function loadStoreContextInTx(
  tx: Prisma.TransactionClient,
  organizationId: number,
  storeId: number,
  now = new Date()
): Promise<StoreTimeContext> {
  const store = await tx.store.findFirst({
    where: { id: storeId, organizationId },
    select: {
      id: true,
      code: true,
      name: true,
      organizationId: true,
      isActive: true,
      timezone: true,
      businessDayCutoffMinute: true,
      organization: {
        select: {
          timezone: true,
          businessDayCutoffMinute: true,
          isActive: true,
        },
      },
    },
  });

  if (!store) {
    throw new InventoryHttpError(404, "STORE_NOT_FOUND", "Outlet not found in organization");
  }
  if (!store.isActive || !store.organization.isActive) {
    throw new InventoryHttpError(409, "STORE_INACTIVE", "Cannot post inventory to an inactive outlet");
  }

  const timeZone = store.timezone || store.organization.timezone || "Asia/Kolkata";
  const cutoffMinute =
    store.businessDayCutoffMinute ?? store.organization.businessDayCutoffMinute ?? 0;

  return {
    store: {
      id: store.id,
      code: store.code,
      name: store.name,
      organizationId: store.organizationId,
      isActive: store.isActive,
      timeZone,
      cutoffMinute,
    },
    occurredAt: now,
    outletCalendarDate: getOutletCalendarDate(now, timeZone),
    outletCalendarDateStr: getOutletCalendarDateStr(now, timeZone),
    businessDate: getOutletBusinessDate(now, timeZone, cutoffMinute),
  };
}

async function lockProductsOrderedInTx(
  tx: Prisma.TransactionClient,
  organizationId: number,
  productIds: number[]
): Promise<Map<number, LockedProductRow>> {
  const uniqueIds = [...new Set(productIds)].sort((a, b) => a - b);
  if (uniqueIds.length === 0) return new Map();

  const rows = await tx.$queryRaw<LockedProductRow[]>`
    SELECT
      "id",
      "sku",
      "name",
      "baseUnit",
      "isWeightBased",
      "trackBatches",
      "requiresExpiry",
      "purchasePrice",
      "isActive"
    FROM "Product"
    WHERE "organizationId" = ${organizationId}
      AND "id" = ANY(${uniqueIds}::int[])
    ORDER BY "id" ASC
    FOR SHARE
  `;

  const map = new Map<number, LockedProductRow>();
  for (const row of rows) {
    map.set(row.id, row);
  }
  for (const pid of uniqueIds) {
    if (!map.has(pid)) {
      throw new InventoryHttpError(404, "PRODUCT_NOT_FOUND", `Product ${pid} not found in organization`);
    }
  }
  return map;
}

async function lockBalancesOrderedInTx(
  tx: Prisma.TransactionClient,
  organizationId: number,
  storeId: number,
  sortedProductIds: number[],
  createIfMissing: boolean
): Promise<Map<number, LockedBalanceRow>> {
  if (createIfMissing) {
    for (const productId of sortedProductIds) {
      await tx.$executeRaw`
        INSERT INTO "StockBalance" ("organizationId", "storeId", "productId", "updatedAt")
        VALUES (${organizationId}, ${storeId}, ${productId}, NOW())
        ON CONFLICT ("storeId", "productId") DO NOTHING
      `;
    }
  }

  const rows = await tx.$queryRaw<LockedBalanceRow[]>`
    SELECT "id", "productId", "onHandQty", "reservedQty", "averageCost", "version"
    FROM "StockBalance"
    WHERE "organizationId" = ${organizationId}
      AND "storeId" = ${storeId}
      AND "productId" = ANY(${sortedProductIds}::int[])
    ORDER BY "productId" ASC
    FOR UPDATE
  `;

  const map = new Map<number, LockedBalanceRow>();
  for (const row of rows) {
    map.set(row.productId, row);
  }
  return map;
}

async function recomputeTrackedAverageCostInTx(
  tx: Prisma.TransactionClient,
  storeId: number,
  productId: number
): Promise<bigint> {
  const batches = await tx.stockBatch.findMany({
    where: {
      storeId,
      productId,
      remainingQty: { gt: 0 },
    },
    select: {
      remainingQty: true,
      costPrice: true,
    },
  });

  let sumQtyMilli = 0n;
  let sumValue = 0n;
  for (const b of batches) {
    const qtyMilli = prismaDecimalToScaled(b.remainingQty, QTY_SCALE);
    const cost4 = prismaDecimalToScaled(b.costPrice, COST_SCALE);
    sumQtyMilli += qtyMilli;
    sumValue += qtyMilli * cost4;
  }

  if (sumQtyMilli <= 0n) return 0n;
  return roundHalfUpDiv(sumValue, sumQtyMilli);
}

/**
 * Canonical sellable quantity calculation shared across inventory reads and deductions.
 * Uses outlet-local calendar date (`expiryDate > outletCalendarDateStr`) and returns 0n when no lot qualifies.
 */
export async function getSellableQtyMilliInTx(
  tx: Prisma.TransactionClient | PrismaClient,
  params: {
    storeId: number;
    productId: number;
    trackBatches: boolean;
    onHandMilli: bigint;
    reservedMilli: bigint;
    outletCalendarDateStr: string;
  }
): Promise<bigint> {
  if (!params.trackBatches) {
    const diff = params.onHandMilli - params.reservedMilli;
    return diff > 0n ? diff : 0n;
  }

  const rows = await tx.$queryRaw<Array<{ sellable: Prisma.Decimal }>>`
    SELECT COALESCE(SUM("remainingQty"), 0) AS "sellable"
    FROM "StockBatch"
    WHERE "storeId" = ${params.storeId}
      AND "productId" = ${params.productId}
      AND "status" = 'ACTIVE'
      AND "remainingQty" > 0
      AND ("expiryDate" IS NULL OR "expiryDate" > ${params.outletCalendarDateStr}::date)
  `;

  const activeNonExpiredMilli = rows[0]?.sellable
    ? prismaDecimalToScaled(rows[0].sellable, QTY_SCALE)
    : 0n;
  const diff = activeNonExpiredMilli - params.reservedMilli;
  return diff > 0n ? diff : 0n;
}

function validateBatchDates(
  mfgDate: Date | null,
  expiryDate: Date | null,
  bestBeforeDate: Date | null,
  sku: string
) {
  if (mfgDate && expiryDate && expiryDate < mfgDate) {
    throw new InventoryHttpError(
      400,
      "INVALID_BATCH_DATES",
      `Expiry date cannot precede manufacturing date for ${sku}`
    );
  }
  if (mfgDate && bestBeforeDate && bestBeforeDate < mfgDate) {
    throw new InventoryHttpError(
      400,
      "INVALID_BATCH_DATES",
      `Best-before date cannot precede manufacturing date for ${sku}`
    );
  }
}

export async function postOpeningStock(
  prisma: PrismaClient,
  request: FastifyRequest,
  input: {
    organizationId: number;
    storeId: number;
    actorAdminId: number;
    actorName: string;
    idempotencyKey: string;
    reason: string;
    referenceNo?: string | null;
    lines: OpeningLineInput[];
    nowOverride?: Date;
  }
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const scopeKey = `store:${input.storeId}`;
  const operation = "STOCK_OPENING";
  const normalizedLines = input.lines.map((l) => ({
    productId: l.productId,
    quantity: String(l.quantity),
    unitCost: l.unitCost !== undefined && l.unitCost !== null ? String(l.unitCost) : null,
    batchNumber: normalizeBatchNumber(l.batchNumber),
    mfgDate: l.mfgDate ?? null,
    expiryDate: l.expiryDate ?? null,
    bestBeforeDate: l.bestBeforeDate ?? null,
  }));

  const requestHash = computeRequestFingerprint({
    organizationId: input.organizationId,
    scopeKey,
    operation,
    actorAdminId: input.actorAdminId,
    payload: {
      storeId: input.storeId,
      reason: input.reason.trim(),
      referenceNo: input.referenceNo?.trim() || null,
      lines: normalizedLines,
    },
  });

  return prisma.$transaction(async (tx) => {
    const claim = await claimIdempotencyInTx(tx, {
      organizationId: input.organizationId,
      storeId: input.storeId,
      scopeKey,
      operation,
      idempotencyKey: input.idempotencyKey,
      requestHash,
      actorAdminId: input.actorAdminId,
    });

    if (!claim.claimed) {
      return {
        statusCode: claim.responseStatus,
        body: claim.responseBody as Record<string, unknown>,
      };
    }

    const ctx = await loadStoreContextInTx(
      tx,
      input.organizationId,
      input.storeId,
      input.nowOverride ?? new Date()
    );

    const sortedProductIds = [...new Set(normalizedLines.map((l) => l.productId))].sort(
      (a, b) => a - b
    );
    const productMap = await lockProductsOrderedInTx(tx, input.organizationId, sortedProductIds);

    // Group & validate lines per product before touching StockBalance
    const groupedLines = new Map<
      number,
      Array<{
        qtyMilli: bigint;
        cost4: bigint;
        batchNumber: string | null;
        mfgDate: Date | null;
        expiryDate: Date | null;
        bestBeforeDate: Date | null;
      }>
    >();

    const seenBatchesByProduct = new Map<number, Set<string>>();

    for (const line of normalizedLines) {
      const product = productMap.get(line.productId)!;
      if (!product.isActive) {
        throw new InventoryHttpError(
          409,
          "PRODUCT_INACTIVE",
          `Cannot post opening stock for archived/inactive product ${product.sku}`
        );
      }

      const qtyCheck = validateProductQuantityScale(line.quantity, product);
      if (!qtyCheck.ok) {
        throw new InventoryHttpError(400, "INVALID_QUANTITY", qtyCheck.message);
      }

      let cost4: bigint;
      try {
        cost4 =
          line.unitCost !== null
            ? parseScaledDecimal(line.unitCost, COST_SCALE, "unitCost")
            : prismaDecimalToScaled(product.purchasePrice, COST_SCALE);
      } catch (err: any) {
        throw new InventoryHttpError(400, "INVALID_UNIT_COST", err?.message || "Invalid unit cost");
      }
      if (cost4 < 0n) {
        throw new InventoryHttpError(400, "INVALID_UNIT_COST", "Unit cost must be non-negative");
      }

      const mfgDate = dateOrNull(line.mfgDate);
      const expiryDate = dateOrNull(line.expiryDate);
      const bestBeforeDate = dateOrNull(line.bestBeforeDate);
      validateBatchDates(mfgDate, expiryDate, bestBeforeDate, product.sku);

      if (!product.trackBatches) {
        if (line.batchNumber || mfgDate || expiryDate || bestBeforeDate) {
          throw new InventoryHttpError(
            400,
            "UNBATCHED_PRODUCT_CANNOT_HAVE_BATCH",
            `Product ${product.sku} does not track batches`
          );
        }
        const existingGroup = groupedLines.get(product.id) ?? [];
        if (existingGroup.length > 0) {
          throw new InventoryHttpError(
            400,
            "DUPLICATE_UNBATCHED_PRODUCT",
            `Unbatched product ${product.sku} should appear only once in an opening posting`
          );
        }
        existingGroup.push({
          qtyMilli: qtyCheck.scaled,
          cost4,
          batchNumber: null,
          mfgDate: null,
          expiryDate: null,
          bestBeforeDate: null,
        });
        groupedLines.set(product.id, existingGroup);
      } else {
        if (!line.batchNumber) {
          throw new InventoryHttpError(
            400,
            "BATCH_NUMBER_REQUIRED",
            `Batch number is required for tracked product ${product.sku}`
          );
        }
        if (product.requiresExpiry && !expiryDate) {
          throw new InventoryHttpError(
            400,
            "EXPIRY_DATE_REQUIRED",
            `Expiry date is required for product ${product.sku}`
          );
        }
        const seen = seenBatchesByProduct.get(product.id) ?? new Set<string>();
        if (seen.has(line.batchNumber)) {
          throw new InventoryHttpError(
            400,
            "DUPLICATE_BATCH_IN_OPENING",
            `Duplicate batch ${line.batchNumber} for product ${product.sku} in opening posting`
          );
        }
        seen.add(line.batchNumber);
        seenBatchesByProduct.set(product.id, seen);

        const group = groupedLines.get(product.id) ?? [];
        group.push({
          qtyMilli: qtyCheck.scaled,
          cost4,
          batchNumber: line.batchNumber,
          mfgDate,
          expiryDate,
          bestBeforeDate,
        });
        groupedLines.set(product.id, group);
      }
    }

    const balanceMap = await lockBalancesOrderedInTx(
      tx,
      input.organizationId,
      input.storeId,
      sortedProductIds,
      true
    );

    // Enforce single opening posting per outlet & SKU under the balance lock
    const existingMovements = await tx.$queryRaw<Array<{ productId: number }>>`
      SELECT DISTINCT "productId"
      FROM "StockMovement"
      WHERE "storeId" = ${input.storeId}
        AND "productId" = ANY(${sortedProductIds}::int[])
    `;
    if (existingMovements.length > 0) {
      const conflictSkus = existingMovements
        .map((m) => productMap.get(m.productId)?.sku || String(m.productId))
        .join(", ");
      throw new InventoryHttpError(
        409,
        "OPENING_ALREADY_POSTED",
        `Opening stock already exists and cannot be posted again for SKU(s): ${conflictSkus}`
      );
    }

    const referenceNo =
      input.referenceNo?.trim() ||
      `OPEN-${ctx.store.code}-${ctx.outletCalendarDateStr.replace(/-/g, "")}`;

    const movementSummaries: Array<Record<string, unknown>> = [];

    for (const productId of sortedProductIds) {
      const product = productMap.get(productId)!;
      const balance = balanceMap.get(productId)!;
      const entries = groupedLines.get(productId)!;

      let runningOnHandMilli = prismaDecimalToScaled(balance.onHandQty, QTY_SCALE);
      let runningAvgCost4 = prismaDecimalToScaled(balance.averageCost, COST_SCALE);

      for (const entry of entries) {
        let batchId: number | null = null;
        let batchPrevStr: string | null = null;
        let batchNextStr: string | null = null;

        if (product.trackBatches) {
          const batch = await tx.stockBatch.create({
            data: {
              organizationId: input.organizationId,
              storeId: input.storeId,
              productId: product.id,
              batchNumber: entry.batchNumber!,
              mfgDate: entry.mfgDate,
              expiryDate: entry.expiryDate,
              bestBeforeDate: entry.bestBeforeDate,
              receivedQty: formatScaledDecimal(entry.qtyMilli, QTY_SCALE),
              remainingQty: formatScaledDecimal(entry.qtyMilli, QTY_SCALE),
              costPrice: formatScaledDecimal(entry.cost4, COST_SCALE),
              status: "ACTIVE",
              receivedAt: ctx.occurredAt,
            },
          });
          batchId = batch.id;
          batchPrevStr = formatScaledDecimal(0n, QTY_SCALE);
          batchNextStr = formatScaledDecimal(entry.qtyMilli, QTY_SCALE);
        }

        const prevQty = runningOnHandMilli;
        const nextQty = prevQty + entry.qtyMilli;
        runningAvgCost4 = blendWeightedCost4(
          prevQty,
          runningAvgCost4,
          entry.qtyMilli,
          entry.cost4
        );
        runningOnHandMilli = nextQty;

        const movement = await tx.stockMovement.create({
          data: {
            organizationId: input.organizationId,
            storeId: input.storeId,
            productId: product.id,
            batchId,
            movementType: "OPENING",
            previousQty: formatScaledDecimal(prevQty, QTY_SCALE),
            movementQty: formatScaledDecimal(entry.qtyMilli, QTY_SCALE),
            updatedQty: formatScaledDecimal(nextQty, QTY_SCALE),
            batchPreviousQty: batchPrevStr,
            batchUpdatedQty: batchNextStr,
            unitCost: formatScaledDecimal(entry.cost4, COST_SCALE),
            reason: input.reason.trim(),
            referenceType: "OPENING_IMPORT",
            referenceNo,
            idempotencyKey: input.idempotencyKey,
            actorAdminId: input.actorAdminId,
            actorName: input.actorName,
            occurredAt: ctx.occurredAt,
            businessDate: ctx.businessDate,
          },
        });

        movementSummaries.push({
          movementId: String(movement.id),
          productId: String(product.id),
          sku: product.sku,
          batchId: batchId ? String(batchId) : null,
          batchNumber: entry.batchNumber,
          movementType: movement.movementType,
          previousQty: Number(movement.previousQty),
          movementQty: Number(movement.movementQty),
          updatedQty: Number(movement.updatedQty),
          unitCost: Number(movement.unitCost),
          businessDate: formatIsoDateUtc(ctx.businessDate),
        });
      }

      const finalAvgCost4 = product.trackBatches
        ? await recomputeTrackedAverageCostInTx(tx, input.storeId, product.id)
        : runningAvgCost4;

      await tx.stockBalance.update({
        where: { id: balance.id },
        data: {
          onHandQty: formatScaledDecimal(runningOnHandMilli, QTY_SCALE),
          averageCost: formatScaledDecimal(finalAvgCost4, COST_SCALE),
          version: { increment: 1 },
          lastMovementAt: ctx.occurredAt,
        },
      });
    }

    await recordAudit(tx, request, {
      storeId: input.storeId,
      resource: "STOCK",
      action: "CREATE",
      entityType: "StockMovement",
      entityId: referenceNo,
      summary: `Posted opening stock at ${ctx.store.code} (${movementSummaries.length} entries)`,
      changes: {
        referenceNo,
        skuCount: sortedProductIds.length,
        movementCount: movementSummaries.length,
      },
    });

    const responseBody = {
      success: true,
      message: "Opening stock posted",
      data: {
        storeId: String(input.storeId),
        storeCode: ctx.store.code,
        referenceNo,
        businessDate: formatIsoDateUtc(ctx.businessDate),
        outletCalendarDate: ctx.outletCalendarDateStr,
        movements: movementSummaries,
      },
    };

    await finalizeIdempotencyInTx(tx, claim.recordId, 201, responseBody);
    return { statusCode: 201, body: responseBody };
  });
}

function isInflowLine(line: { movementType: string; direction?: "IN" | "OUT" | null }): boolean {
  if (line.movementType === "STOCK_IN") return true;
  if (line.movementType === "ADJUSTMENT") return line.direction === "IN";
  return false;
}

export async function postStockMovements(
  prisma: PrismaClient,
  request: FastifyRequest,
  input: {
    organizationId: number;
    storeId: number;
    actorAdminId: number;
    actorName: string;
    idempotencyKey: string;
    reason: string;
    referenceNo?: string | null;
    lines: MovementLineInput[];
    nowOverride?: Date;
  }
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const scopeKey = `store:${input.storeId}`;
  const operation = "STOCK_MOVEMENT";

  const normalizedLines = input.lines.map((l) => ({
    productId: l.productId,
    movementType: l.movementType,
    direction: l.movementType === "ADJUSTMENT" ? l.direction ?? null : null,
    quantity: String(l.quantity),
    unitCost: l.unitCost !== undefined && l.unitCost !== null ? String(l.unitCost) : null,
    batchId: l.batchId ?? null,
    batchNumber: normalizeBatchNumber(l.batchNumber),
    mfgDate: l.mfgDate ?? null,
    expiryDate: l.expiryDate ?? null,
    bestBeforeDate: l.bestBeforeDate ?? null,
    reason: l.reason?.trim() || null,
  }));

  const requestHash = computeRequestFingerprint({
    organizationId: input.organizationId,
    scopeKey,
    operation,
    actorAdminId: input.actorAdminId,
    payload: {
      storeId: input.storeId,
      reason: input.reason.trim(),
      referenceNo: input.referenceNo?.trim() || null,
      lines: normalizedLines,
    },
  });

  return prisma.$transaction(async (tx) => {
    const claim = await claimIdempotencyInTx(tx, {
      organizationId: input.organizationId,
      storeId: input.storeId,
      scopeKey,
      operation,
      idempotencyKey: input.idempotencyKey,
      requestHash,
      actorAdminId: input.actorAdminId,
    });

    if (!claim.claimed) {
      return {
        statusCode: claim.responseStatus,
        body: claim.responseBody as Record<string, unknown>,
      };
    }

    const ctx = await loadStoreContextInTx(
      tx,
      input.organizationId,
      input.storeId,
      input.nowOverride ?? new Date()
    );

    // Sort lines deterministically by productId ASC while preserving original relative order within a SKU
    const sortedLines = [...normalizedLines].sort((a, b) => a.productId - b.productId);
    const sortedProductIds = [...new Set(sortedLines.map((l) => l.productId))];
    const productMap = await lockProductsOrderedInTx(tx, input.organizationId, sortedProductIds);

    // Aggregate repeated unbatched/FEFO outflow lines with identical attributes before locking
    const aggregatedLines: typeof sortedLines = [];
    for (const line of sortedLines) {
      if (line.movementType === "ADJUSTMENT" && !line.direction) {
        throw new InventoryHttpError(
          400,
          "DIRECTION_REQUIRED",
          "ADJUSTMENT line requires direction ('IN' or 'OUT')"
        );
      }

      const product = productMap.get(line.productId)!;
      const qtyCheck = validateProductQuantityScale(line.quantity, product);
      if (!qtyCheck.ok) {
        throw new InventoryHttpError(400, "INVALID_QUANTITY", qtyCheck.message);
      }

      const prev = aggregatedLines[aggregatedLines.length - 1];
      const canMerge =
        prev &&
        prev.productId === line.productId &&
        prev.movementType === line.movementType &&
        prev.direction === line.direction &&
        prev.batchId === null &&
        line.batchId === null &&
        prev.batchNumber === null &&
        line.batchNumber === null &&
        !isInflowLine(line) &&
        prev.reason === line.reason;

      if (canMerge) {
        const prevScaled = parseScaledDecimal(prev.quantity, QTY_SCALE);
        prev.quantity = formatScaledDecimal(prevScaled + qtyCheck.scaled, QTY_SCALE);
      } else {
        aggregatedLines.push({ ...line, quantity: formatScaledDecimal(qtyCheck.scaled, QTY_SCALE) });
      }
    }

    const hasAnyInflow = aggregatedLines.some(isInflowLine);
    const balanceMap = await lockBalancesOrderedInTx(
      tx,
      input.organizationId,
      input.storeId,
      sortedProductIds,
      hasAnyInflow
    );

    const referenceNo =
      input.referenceNo?.trim() ||
      `STK-${ctx.store.code}-${ctx.outletCalendarDateStr.replace(/-/g, "")}`;

    const movementSummaries: Array<Record<string, unknown>> = [];

    // Group aggregated lines by productId for atomic per-product balance updates
    const linesByProduct = new Map<number, typeof aggregatedLines>();
    for (const l of aggregatedLines) {
      const list = linesByProduct.get(l.productId) ?? [];
      list.push(l);
      linesByProduct.set(l.productId, list);
    }

    for (const productId of sortedProductIds) {
      const product = productMap.get(productId)!;
      const balance = balanceMap.get(productId);
      const skuLines = linesByProduct.get(productId)!;

      let runningOnHandMilli = balance
        ? prismaDecimalToScaled(balance.onHandQty, QTY_SCALE)
        : 0n;
      const reservedMilli = balance
        ? prismaDecimalToScaled(balance.reservedQty, QTY_SCALE)
        : 0n;
      let runningAvgCost4 = balance
        ? prismaDecimalToScaled(balance.averageCost, COST_SCALE)
        : 0n;

      for (const line of skuLines) {
        const inflow = isInflowLine(line);
        const qtyCheck = validateProductQuantityScale(line.quantity, product);
        if (!qtyCheck.ok) {
          throw new InventoryHttpError(400, "INVALID_QUANTITY", qtyCheck.message);
        }
        const qtyMilli = qtyCheck.scaled;
        const lineReason = line.reason || input.reason.trim();

        if (inflow) {
          if (!product.isActive) {
            throw new InventoryHttpError(
              409,
              "PRODUCT_INACTIVE",
              `Cannot receive stock into archived/inactive product ${product.sku}`
            );
          }

          let inCost4: bigint;
          try {
            inCost4 =
              line.unitCost !== null
                ? parseScaledDecimal(line.unitCost, COST_SCALE, "unitCost")
                : prismaDecimalToScaled(product.purchasePrice, COST_SCALE);
          } catch (err: any) {
            throw new InventoryHttpError(
              400,
              "INVALID_UNIT_COST",
              err?.message || "Invalid unit cost"
            );
          }
          if (inCost4 < 0n) {
            throw new InventoryHttpError(400, "INVALID_UNIT_COST", "Unit cost must be non-negative");
          }

          if (!product.trackBatches) {
            if (
              line.batchId ||
              line.batchNumber ||
              line.mfgDate ||
              line.expiryDate ||
              line.bestBeforeDate
            ) {
              throw new InventoryHttpError(
                400,
                "UNBATCHED_PRODUCT_CANNOT_HAVE_BATCH",
                `Product ${product.sku} does not track batches`
              );
            }

            const prevQty = runningOnHandMilli;
            const nextQty = prevQty + qtyMilli;
            runningAvgCost4 = blendWeightedCost4(prevQty, runningAvgCost4, qtyMilli, inCost4);
            runningOnHandMilli = nextQty;

            const movement = await tx.stockMovement.create({
              data: {
                organizationId: input.organizationId,
                storeId: input.storeId,
                productId: product.id,
                batchId: null,
                movementType: line.movementType,
                previousQty: formatScaledDecimal(prevQty, QTY_SCALE),
                movementQty: formatScaledDecimal(qtyMilli, QTY_SCALE),
                updatedQty: formatScaledDecimal(nextQty, QTY_SCALE),
                batchPreviousQty: null,
                batchUpdatedQty: null,
                unitCost: formatScaledDecimal(inCost4, COST_SCALE),
                reason: lineReason,
                referenceType: "MANUAL_ADJUSTMENT",
                referenceNo,
                idempotencyKey: input.idempotencyKey,
                actorAdminId: input.actorAdminId,
                actorName: input.actorName,
                occurredAt: ctx.occurredAt,
                businessDate: ctx.businessDate,
              },
            });

            movementSummaries.push({
              movementId: String(movement.id),
              productId: String(product.id),
              sku: product.sku,
              batchId: null,
              batchNumber: null,
              movementType: movement.movementType,
              previousQty: Number(movement.previousQty),
              movementQty: Number(movement.movementQty),
              updatedQty: Number(movement.updatedQty),
              unitCost: Number(movement.unitCost),
              businessDate: formatIsoDateUtc(ctx.businessDate),
            });
          } else {
            // Batch-tracked inflow: target by batchId or batchNumber
            const mfgDate = dateOrNull(line.mfgDate);
            const expiryDate = dateOrNull(line.expiryDate);
            const bestBeforeDate = dateOrNull(line.bestBeforeDate);
            validateBatchDates(mfgDate, expiryDate, bestBeforeDate, product.sku);

            if (!line.batchId && !line.batchNumber) {
              throw new InventoryHttpError(
                400,
                "BATCH_NUMBER_REQUIRED",
                `Batch number or batchId is required for tracked product ${product.sku}`
              );
            }
            if (product.requiresExpiry && !expiryDate && !line.batchId) {
              throw new InventoryHttpError(
                400,
                "EXPIRY_DATE_REQUIRED",
                `Expiry date is required for product ${product.sku}`
              );
            }

            const existingRows = line.batchId
              ? await tx.$queryRaw<LockedBatchRow[]>`
                  SELECT * FROM "StockBatch"
                  WHERE "organizationId" = ${input.organizationId}
                    AND "storeId" = ${input.storeId}
                    AND "productId" = ${product.id}
                    AND "id" = ${line.batchId}
                  FOR UPDATE
                `
              : await tx.$queryRaw<LockedBatchRow[]>`
                  SELECT * FROM "StockBatch"
                  WHERE "organizationId" = ${input.organizationId}
                    AND "storeId" = ${input.storeId}
                    AND "productId" = ${product.id}
                    AND "batchNumber" = ${line.batchNumber}
                  FOR UPDATE
                `;

            let targetBatch: LockedBatchRow;
            let batchPrevMilli = 0n;
            let batchNextMilli = qtyMilli;

            if (existingRows.length > 0) {
              const existing = existingRows[0];
              if (line.expiryDate !== null && !datesEqual(existing.expiryDate, expiryDate)) {
                throw new InventoryHttpError(
                  409,
                  "BATCH_EXPIRY_MISMATCH",
                  `Batch ${existing.batchNumber} already exists with a different expiry date`
                );
              }
              if (
                line.bestBeforeDate !== null &&
                !datesEqual(existing.bestBeforeDate, bestBeforeDate)
              ) {
                throw new InventoryHttpError(
                  409,
                  "BATCH_EXPIRY_MISMATCH",
                  `Batch ${existing.batchNumber} already exists with a different best-before date`
                );
              }

              batchPrevMilli = prismaDecimalToScaled(existing.remainingQty, QTY_SCALE);
              const existingCost4 = prismaDecimalToScaled(existing.costPrice, COST_SCALE);
              const existingReceivedMilli = prismaDecimalToScaled(existing.receivedQty, QTY_SCALE);
              batchNextMilli = batchPrevMilli + qtyMilli;

              // Blend incoming cost with remaining stock in the lot; retain receipt cost on inflow movement
              const blendedBatchCost4 = blendWeightedCost4(
                batchPrevMilli,
                existingCost4,
                qtyMilli,
                inCost4
              );

              const nextStatus: StockBatchStatus =
                existing.status === "QUARANTINED" ? "QUARANTINED" : "ACTIVE";

              const updatedBatch = await tx.stockBatch.update({
                where: { id: existing.id },
                data: {
                  receivedQty: formatScaledDecimal(existingReceivedMilli + qtyMilli, QTY_SCALE),
                  remainingQty: formatScaledDecimal(batchNextMilli, QTY_SCALE),
                  costPrice: formatScaledDecimal(blendedBatchCost4, COST_SCALE),
                  status: nextStatus,
                },
              });
              targetBatch = updatedBatch;
            } else {
              if (!line.batchNumber) {
                throw new InventoryHttpError(
                  404,
                  "BATCH_NOT_FOUND",
                  `Batch ${line.batchId} not found for product ${product.sku}`
                );
              }
              if (product.requiresExpiry && !expiryDate) {
                throw new InventoryHttpError(
                  400,
                  "EXPIRY_DATE_REQUIRED",
                  `Expiry date is required for product ${product.sku}`
                );
              }
              targetBatch = await tx.stockBatch.create({
                data: {
                  organizationId: input.organizationId,
                  storeId: input.storeId,
                  productId: product.id,
                  batchNumber: line.batchNumber,
                  mfgDate,
                  expiryDate,
                  bestBeforeDate,
                  receivedQty: formatScaledDecimal(qtyMilli, QTY_SCALE),
                  remainingQty: formatScaledDecimal(qtyMilli, QTY_SCALE),
                  costPrice: formatScaledDecimal(inCost4, COST_SCALE),
                  status: "ACTIVE",
                  receivedAt: ctx.occurredAt,
                },
              });
            }

            const prevQty = runningOnHandMilli;
            const nextQty = prevQty + qtyMilli;
            runningOnHandMilli = nextQty;

            const movement = await tx.stockMovement.create({
              data: {
                organizationId: input.organizationId,
                storeId: input.storeId,
                productId: product.id,
                batchId: targetBatch.id,
                movementType: line.movementType,
                previousQty: formatScaledDecimal(prevQty, QTY_SCALE),
                movementQty: formatScaledDecimal(qtyMilli, QTY_SCALE),
                updatedQty: formatScaledDecimal(nextQty, QTY_SCALE),
                batchPreviousQty: formatScaledDecimal(batchPrevMilli, QTY_SCALE),
                batchUpdatedQty: formatScaledDecimal(batchNextMilli, QTY_SCALE),
                unitCost: formatScaledDecimal(inCost4, COST_SCALE),
                reason: lineReason,
                referenceType: "MANUAL_ADJUSTMENT",
                referenceNo,
                idempotencyKey: input.idempotencyKey,
                actorAdminId: input.actorAdminId,
                actorName: input.actorName,
                occurredAt: ctx.occurredAt,
                businessDate: ctx.businessDate,
              },
            });

            movementSummaries.push({
              movementId: String(movement.id),
              productId: String(product.id),
              sku: product.sku,
              batchId: String(targetBatch.id),
              batchNumber: targetBatch.batchNumber,
              movementType: movement.movementType,
              previousQty: Number(movement.previousQty),
              movementQty: Number(movement.movementQty),
              updatedQty: Number(movement.updatedQty),
              batchPreviousQty: Number(movement.batchPreviousQty),
              batchUpdatedQty: Number(movement.batchUpdatedQty),
              unitCost: Number(movement.unitCost),
              businessDate: formatIsoDateUtc(ctx.businessDate),
            });
          }
        } else {
          // Outflow (STOCK_OUT, negative ADJUSTMENT, DAMAGED, EXPIRED, MISSING)
          if (!balance) {
            throw new InventoryHttpError(
              409,
              "INSUFFICIENT_STOCK",
              `Insufficient sellable stock for ${product.sku}: available 0, requested ${formatScaledDecimal(qtyMilli, QTY_SCALE)}`
            );
          }

          if (!product.trackBatches) {
            if (
              line.batchId ||
              line.batchNumber ||
              line.mfgDate ||
              line.expiryDate ||
              line.bestBeforeDate
            ) {
              throw new InventoryHttpError(
                400,
                "UNBATCHED_PRODUCT_CANNOT_HAVE_BATCH",
                `Product ${product.sku} does not track batches`
              );
            }
            if (line.movementType === "EXPIRED") {
              throw new InventoryHttpError(
                400,
                "UNBATCHED_PRODUCT_NO_EXPIRY",
                `Unbatched product ${product.sku} has no expiry lots to write off`
              );
            }

            const availableMilli = runningOnHandMilli - reservedMilli;
            if (availableMilli < qtyMilli) {
              throw new InventoryHttpError(
                409,
                "INSUFFICIENT_STOCK",
                `Insufficient stock for ${product.sku}: available ${formatScaledDecimal(
                  availableMilli > 0n ? availableMilli : 0n,
                  QTY_SCALE
                )}, requested ${formatScaledDecimal(qtyMilli, QTY_SCALE)}`
              );
            }

            const prevQty = runningOnHandMilli;
            const nextQty = prevQty - qtyMilli;
            const appliedCost4 = runningAvgCost4;
            runningOnHandMilli = nextQty;
            if (nextQty === 0n) {
              runningAvgCost4 = 0n;
            }

            const movement = await tx.stockMovement.create({
              data: {
                organizationId: input.organizationId,
                storeId: input.storeId,
                productId: product.id,
                batchId: null,
                movementType: line.movementType,
                previousQty: formatScaledDecimal(prevQty, QTY_SCALE),
                movementQty: formatScaledDecimal(-qtyMilli, QTY_SCALE),
                updatedQty: formatScaledDecimal(nextQty, QTY_SCALE),
                batchPreviousQty: null,
                batchUpdatedQty: null,
                unitCost: formatScaledDecimal(appliedCost4, COST_SCALE),
                reason: lineReason,
                referenceType: "MANUAL_ADJUSTMENT",
                referenceNo,
                idempotencyKey: input.idempotencyKey,
                actorAdminId: input.actorAdminId,
                actorName: input.actorName,
                occurredAt: ctx.occurredAt,
                businessDate: ctx.businessDate,
              },
            });

            movementSummaries.push({
              movementId: String(movement.id),
              productId: String(product.id),
              sku: product.sku,
              batchId: null,
              batchNumber: null,
              movementType: movement.movementType,
              previousQty: Number(movement.previousQty),
              movementQty: Number(movement.movementQty),
              updatedQty: Number(movement.updatedQty),
              unitCost: Number(movement.unitCost),
              businessDate: formatIsoDateUtc(ctx.businessDate),
            });
          } else {
            // Tracked outflow
            let batchesToDeduct: LockedBatchRow[] = [];

            if (line.batchId) {
              const rows = await tx.$queryRaw<LockedBatchRow[]>`
                SELECT * FROM "StockBatch"
                WHERE "organizationId" = ${input.organizationId}
                  AND "storeId" = ${input.storeId}
                  AND "productId" = ${product.id}
                  AND "id" = ${line.batchId}
                FOR UPDATE
              `;
              if (rows.length === 0) {
                throw new InventoryHttpError(
                  404,
                  "BATCH_NOT_FOUND",
                  `Batch ${line.batchId} not found for ${product.sku}`
                );
              }
              const target = rows[0];
              const targetRemMilli = prismaDecimalToScaled(target.remainingQty, QTY_SCALE);
              if (targetRemMilli < qtyMilli) {
                throw new InventoryHttpError(
                  409,
                  "INSUFFICIENT_BATCH_STOCK",
                  `Insufficient quantity in batch ${target.batchNumber}`
                );
              }

              if (line.movementType === "STOCK_OUT") {
                if (target.status !== "ACTIVE") {
                  throw new InventoryHttpError(
                    409,
                    "BATCH_NOT_ACTIVE",
                    `Batch ${target.batchNumber} is ${target.status} and cannot be deducted by STOCK_OUT`
                  );
                }
                if (
                  target.expiryDate &&
                  formatIsoDateUtc(target.expiryDate) <= ctx.outletCalendarDateStr
                ) {
                  throw new InventoryHttpError(
                    409,
                    "BATCH_EXPIRED",
                    `Batch ${target.batchNumber} is expired as of ${ctx.outletCalendarDateStr}`
                  );
                }
              } else if (line.movementType === "EXPIRED") {
                if (
                  !target.expiryDate ||
                  formatIsoDateUtc(target.expiryDate) > ctx.outletCalendarDateStr
                ) {
                  throw new InventoryHttpError(
                    400,
                    "BATCH_NOT_EXPIRED",
                    `Batch ${target.batchNumber} has not reached its expiry date (${ctx.outletCalendarDateStr})`
                  );
                }
              }
              batchesToDeduct = [target];
            } else if (line.movementType === "EXPIRED") {
              batchesToDeduct = await tx.$queryRaw<LockedBatchRow[]>`
                SELECT * FROM "StockBatch"
                WHERE "storeId" = ${input.storeId}
                  AND "productId" = ${product.id}
                  AND "status" IN ('ACTIVE', 'QUARANTINED')
                  AND "remainingQty" > 0
                  AND "expiryDate" IS NOT NULL
                  AND "expiryDate" <= ${ctx.outletCalendarDateStr}::date
                ORDER BY "expiryDate" ASC, "receivedAt" ASC, "id" ASC
                FOR UPDATE
              `;
            } else {
              // STOCK_OUT, DAMAGED, MISSING, negative ADJUSTMENT without explicit batchId -> FEFO eligible active lots
              batchesToDeduct = await tx.$queryRaw<LockedBatchRow[]>`
                SELECT * FROM "StockBatch"
                WHERE "storeId" = ${input.storeId}
                  AND "productId" = ${product.id}
                  AND "status" = 'ACTIVE'
                  AND "remainingQty" > 0
                  AND ("expiryDate" IS NULL OR "expiryDate" > ${ctx.outletCalendarDateStr}::date)
                ORDER BY "expiryDate" ASC NULLS LAST, "receivedAt" ASC, "id" ASC
                FOR UPDATE
              `;
            }

            const physicalUnreservedMilli =
              runningOnHandMilli > reservedMilli ? runningOnHandMilli - reservedMilli : 0n;
            const totalEligibleMilli = batchesToDeduct.reduce(
              (acc, b) => acc + prismaDecimalToScaled(b.remainingQty, QTY_SCALE),
              0n
            );
            const effectiveAvailableMilli =
              !line.batchId && line.movementType !== "EXPIRED"
                ? totalEligibleMilli < physicalUnreservedMilli
                  ? totalEligibleMilli
                  : physicalUnreservedMilli
                : totalEligibleMilli;

            if (effectiveAvailableMilli < qtyMilli) {
              throw new InventoryHttpError(
                409,
                line.movementType === "EXPIRED" ? "INSUFFICIENT_EXPIRED_STOCK" : "INSUFFICIENT_STOCK",
                line.movementType === "EXPIRED"
                  ? `Insufficient expired stock for ${product.sku}`
                  : `Insufficient sellable stock for ${product.sku}: available ${formatScaledDecimal(
                      effectiveAvailableMilli,
                      QTY_SCALE
                    )}, requested ${formatScaledDecimal(qtyMilli, QTY_SCALE)}`
              );
            }

            let leftToDeductMilli = qtyMilli;
            for (const batch of batchesToDeduct) {
              if (leftToDeductMilli <= 0n) break;
              const batchPrevMilli = prismaDecimalToScaled(batch.remainingQty, QTY_SCALE);
              if (batchPrevMilli <= 0n) continue;

              const takeMilli =
                batchPrevMilli >= leftToDeductMilli ? leftToDeductMilli : batchPrevMilli;
              const batchNextMilli = batchPrevMilli - takeMilli;
              const lotCost4 = prismaDecimalToScaled(batch.costPrice, COST_SCALE);

              await tx.stockBatch.update({
                where: { id: batch.id },
                data: {
                  remainingQty: formatScaledDecimal(batchNextMilli, QTY_SCALE),
                  status: batchNextMilli === 0n ? "DEPLETED" : batch.status,
                  ...(batchNextMilli === 0n && batch.status === "QUARANTINED"
                    ? { quarantineReason: null }
                    : {}),
                },
              });

              const prevQty = runningOnHandMilli;
              const nextQty = prevQty - takeMilli;
              runningOnHandMilli = nextQty;
              leftToDeductMilli -= takeMilli;

              const movement = await tx.stockMovement.create({
                data: {
                  organizationId: input.organizationId,
                  storeId: input.storeId,
                  productId: product.id,
                  batchId: batch.id,
                  movementType: line.movementType,
                  previousQty: formatScaledDecimal(prevQty, QTY_SCALE),
                  movementQty: formatScaledDecimal(-takeMilli, QTY_SCALE),
                  updatedQty: formatScaledDecimal(nextQty, QTY_SCALE),
                  batchPreviousQty: formatScaledDecimal(batchPrevMilli, QTY_SCALE),
                  batchUpdatedQty: formatScaledDecimal(batchNextMilli, QTY_SCALE),
                  unitCost: formatScaledDecimal(lotCost4, COST_SCALE),
                  reason: lineReason,
                  referenceType: "MANUAL_ADJUSTMENT",
                  referenceNo,
                  idempotencyKey: input.idempotencyKey,
                  actorAdminId: input.actorAdminId,
                  actorName: input.actorName,
                  occurredAt: ctx.occurredAt,
                  businessDate: ctx.businessDate,
                },
              });

              movementSummaries.push({
                movementId: String(movement.id),
                productId: String(product.id),
                sku: product.sku,
                batchId: String(batch.id),
                batchNumber: batch.batchNumber,
                movementType: movement.movementType,
                previousQty: Number(movement.previousQty),
                movementQty: Number(movement.movementQty),
                updatedQty: Number(movement.updatedQty),
                batchPreviousQty: Number(movement.batchPreviousQty),
                batchUpdatedQty: Number(movement.batchUpdatedQty),
                unitCost: Number(movement.unitCost),
                businessDate: formatIsoDateUtc(ctx.businessDate),
              });
            }
          }
        }
      }

      if (balance) {
        const finalAvgCost4 = product.trackBatches
          ? await recomputeTrackedAverageCostInTx(tx, input.storeId, product.id)
          : runningAvgCost4;

        await tx.stockBalance.update({
          where: { id: balance.id },
          data: {
            onHandQty: formatScaledDecimal(runningOnHandMilli, QTY_SCALE),
            averageCost: formatScaledDecimal(finalAvgCost4, COST_SCALE),
            version: { increment: 1 },
            lastMovementAt: ctx.occurredAt,
          },
        });
      }
    }

    await recordAudit(tx, request, {
      storeId: input.storeId,
      resource: "STOCK",
      action: "UPDATE",
      entityType: "StockMovement",
      entityId: referenceNo,
      summary: `Posted ${movementSummaries.length} inventory movement(s) at ${ctx.store.code}`,
      changes: {
        referenceNo,
        movementCount: movementSummaries.length,
        reason: input.reason.trim(),
      },
    });

    const responseBody = {
      success: true,
      message: "Stock movements posted",
      data: {
        storeId: String(input.storeId),
        storeCode: ctx.store.code,
        referenceNo,
        businessDate: formatIsoDateUtc(ctx.businessDate),
        outletCalendarDate: ctx.outletCalendarDateStr,
        movements: movementSummaries,
      },
    };

    await finalizeIdempotencyInTx(tx, claim.recordId, 201, responseBody);
    return { statusCode: 201, body: responseBody };
  });
}

export async function updateBatchStatus(
  prisma: PrismaClient,
  request: FastifyRequest,
  input: {
    organizationId: number;
    storeId: number;
    batchId: number;
    actorAdminId: number;
    idempotencyKey: string;
    status: "ACTIVE" | "QUARANTINED";
    quarantineReason?: string | null;
  }
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const scopeKey = `store:${input.storeId}`;
  const operation = "STOCK_BATCH_STATUS";
  const reasonTrimmed = input.quarantineReason?.trim() || null;

  const requestHash = computeRequestFingerprint({
    organizationId: input.organizationId,
    scopeKey,
    operation,
    actorAdminId: input.actorAdminId,
    payload: {
      storeId: input.storeId,
      batchId: input.batchId,
      status: input.status,
      quarantineReason: input.status === "QUARANTINED" ? reasonTrimmed : null,
    },
  });

  return prisma.$transaction(async (tx) => {
    const claim = await claimIdempotencyInTx(tx, {
      organizationId: input.organizationId,
      storeId: input.storeId,
      scopeKey,
      operation,
      idempotencyKey: input.idempotencyKey,
      requestHash,
      actorAdminId: input.actorAdminId,
    });

    if (!claim.claimed) {
      return {
        statusCode: claim.responseStatus,
        body: claim.responseBody as Record<string, unknown>,
      };
    }

    const ctx = await loadStoreContextInTx(tx, input.organizationId, input.storeId);

    const rows = await tx.$queryRaw<LockedBatchRow[]>`
      SELECT * FROM "StockBatch"
      WHERE "organizationId" = ${input.organizationId}
        AND "storeId" = ${input.storeId}
        AND "id" = ${input.batchId}
      FOR UPDATE
    `;

    if (rows.length === 0) {
      throw new InventoryHttpError(404, "BATCH_NOT_FOUND", "Stock batch not found in this outlet");
    }

    const batch = rows[0];
    const remMilli = prismaDecimalToScaled(batch.remainingQty, QTY_SCALE);
    if (batch.status === "DEPLETED" || remMilli <= 0n) {
      throw new InventoryHttpError(
        409,
        "BATCH_DEPLETED",
        `Cannot change status of depleted batch ${batch.batchNumber}`
      );
    }

    if (input.status === "QUARANTINED" && !reasonTrimmed) {
      throw new InventoryHttpError(
        400,
        "QUARANTINE_REASON_REQUIRED",
        "A non-empty reason is required to quarantine a batch"
      );
    }

    const updated = await tx.stockBatch.update({
      where: { id: batch.id },
      data: {
        status: input.status,
        quarantineReason: input.status === "QUARANTINED" ? reasonTrimmed : null,
      },
      include: { product: { select: { sku: true, name: true } } },
    });

    await recordAudit(tx, request, {
      storeId: input.storeId,
      resource: "STOCK",
      action: "UPDATE",
      entityType: "StockBatch",
      entityId: updated.id,
      summary: `Changed batch ${updated.batchNumber} (${updated.product.sku}) status from ${batch.status} to ${updated.status} at ${ctx.store.code}`,
      changes: {
        previousStatus: batch.status,
        nextStatus: updated.status,
        quarantineReason: updated.quarantineReason,
      },
    });

    const responseBody = {
      success: true,
      message: `Batch ${updated.batchNumber} updated to ${updated.status}`,
      data: {
        id: String(updated.id),
        storeId: String(updated.storeId),
        productId: String(updated.productId),
        batchNumber: updated.batchNumber,
        status: updated.status,
        quarantineReason: updated.quarantineReason,
        remainingQty: Number(updated.remainingQty),
      },
    };

    await finalizeIdempotencyInTx(tx, claim.recordId, 200, responseBody);
    return { statusCode: 200, body: responseBody };
  });
}

export async function reconcileOutletInventory(
  prisma: PrismaClient,
  organizationId: number,
  storeId: number
) {
  const balances = await prisma.stockBalance.findMany({
    where: { organizationId, storeId },
    include: {
      product: { select: { id: true, sku: true, name: true, trackBatches: true } },
    },
    orderBy: { productId: "asc" },
  });

  const discrepancies: Array<Record<string, unknown>> = [];

  for (const b of balances) {
    const onHandMilli = prismaDecimalToScaled(b.onHandQty, QTY_SCALE);

    const [movements, batches] = await Promise.all([
      prisma.stockMovement.findMany({
        where: { storeId, productId: b.productId },
        orderBy: { id: "asc" },
        select: {
          id: true,
          batchId: true,
          previousQty: true,
          movementQty: true,
          updatedQty: true,
        },
      }),
      prisma.stockBatch.findMany({
        where: { storeId, productId: b.productId },
        select: { id: true, remainingQty: true },
      }),
    ]);

    let movementSumMilli = 0n;
    let chainBroken = false;
    let expectedPrev = 0n;
    let batchNullMismatch = 0;

    for (const m of movements) {
      const prev = prismaDecimalToScaled(m.previousQty, QTY_SCALE);
      const delta = prismaDecimalToScaled(m.movementQty, QTY_SCALE);
      const upd = prismaDecimalToScaled(m.updatedQty, QTY_SCALE);
      if (prev !== expectedPrev || prev + delta !== upd) {
        chainBroken = true;
      }
      expectedPrev = upd;
      movementSumMilli += delta;

      if (b.product.trackBatches && m.batchId === null) batchNullMismatch++;
      if (!b.product.trackBatches && m.batchId !== null) batchNullMismatch++;
    }

    const batchSumMilli = batches.reduce(
      (sum, lot) => sum + prismaDecimalToScaled(lot.remainingQty, QTY_SCALE),
      0n
    );

    const batchMismatch = b.product.trackBatches
      ? batchSumMilli !== onHandMilli
      : batches.length > 0;

    if (
      movementSumMilli !== onHandMilli ||
      chainBroken ||
      batchMismatch ||
      batchNullMismatch > 0
    ) {
      discrepancies.push({
        productId: String(b.productId),
        sku: b.product.sku,
        trackBatches: b.product.trackBatches,
        balanceOnHand: formatScaledDecimal(onHandMilli, QTY_SCALE),
        movementSum: formatScaledDecimal(movementSumMilli, QTY_SCALE),
        batchRemainingSum: formatScaledDecimal(batchSumMilli, QTY_SCALE),
        batchCount: batches.length,
        chainBroken,
        batchNullMismatch,
      });
    }
  }

  return {
    ok: discrepancies.length === 0,
    storeId: String(storeId),
    checkedSkus: balances.length,
    discrepancyCount: discrepancies.length,
    discrepancies,
  };
}

export { computeValueMoney2 };
