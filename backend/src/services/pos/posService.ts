import type { FastifyRequest } from "fastify";
import type { Prisma, PrismaClient, TenderMethod } from "../../../generated/prisma/client.js";
import {
  COST_SCALE,
  MONEY_SCALE,
  QTY_SCALE,
  blendWeightedCost4,
  formatScaledDecimal,
  parseScaledDecimal,
  prismaDecimalToScaled,
  roundHalfUpDiv,
  validateProductQuantityScale,
} from "../inventory/decimal.js";
import {
  formatIsoDateUtc,
  getOutletBusinessDate,
  getOutletCalendarDateStr,
} from "../inventory/businessDate.js";
import {
  claimIdempotencyInTx,
  computeRequestFingerprint,
  finalizeIdempotencyInTx,
} from "../inventory/idempotency.js";
import { loadStoreContextInTx } from "../inventory/stockService.js";
import { isUniqueViolation, recordAudit } from "../../utils/audit.js";

export class PosServiceError extends Error {
  statusCode: number;
  code: string;
  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

function getFiscalYearInfo(calendarDateStr: string): { seriesKey: string; shortYear: string } {
  const [yStr, mStr] = calendarDateStr.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const fyStart = m >= 4 ? y : y - 1;
  const fyEnd = fyStart + 1;
  return {
    seriesKey: `FY${String(fyStart).slice(-2)}-${String(fyEnd).slice(-2)}`,
    shortYear: String(fyStart).slice(-2),
  };
}

async function allocateDocumentNumberInTx(
  tx: Prisma.TransactionClient,
  params: {
    organizationId: number;
    storeId: number;
    docType: "SALE_INVOICE" | "SALES_RETURN";
    calendarDateStr: string;
  }
): Promise<{ documentSequenceId: number; documentNo: string }> {
  const { seriesKey, shortYear } = getFiscalYearInfo(params.calendarDateStr);
  const storeTag = String(params.storeId).padStart(2, "0").slice(-2);
  const defaultPrefix =
    params.docType === "SALE_INVOICE"
      ? `C${storeTag}-${shortYear}-`
      : `R${storeTag}-${shortYear}-`;

  await tx.documentSequence.upsert({
    where: {
      storeId_docType_seriesKey: {
        storeId: params.storeId,
        docType: params.docType,
        seriesKey,
      },
    },
    update: {},
    create: {
      organizationId: params.organizationId,
      storeId: params.storeId,
      docType: params.docType,
      seriesKey,
      prefix: defaultPrefix,
      padWidth: 7,
      nextSeq: 1n,
      isActive: true,
    },
  });

  const rows = await tx.$queryRaw<
    Array<{ id: number; prefix: string; padWidth: number; allocatedSeq: bigint }>
  >`
    UPDATE "DocumentSequence"
    SET "nextSeq" = "nextSeq" + 1, "updatedAt" = NOW()
    WHERE "storeId" = ${params.storeId}
      AND "docType" = ${params.docType}::"DocumentSequenceType"
      AND "seriesKey" = ${seriesKey}
    RETURNING "id", "prefix", "padWidth", ("nextSeq" - 1) AS "allocatedSeq"
  `;
  const seq = rows[0];
  if (!seq) {
    throw new PosServiceError(500, "SEQUENCE_ERROR", "Failed to allocate document number");
  }
  const padded = String(seq.allocatedSeq).padStart(seq.padWidth, "0");
  return {
    documentSequenceId: seq.id,
    documentNo: `${seq.prefix}${padded}`,
  };
}

export function serializeSale(s: any) {
  return {
    id: String(s.id),
    organizationId: String(s.organizationId),
    storeId: String(s.storeId),
    store: s.store ? { id: String(s.store.id), code: s.store.code, name: s.store.name, city: s.store.city } : null,
    registerId: String(s.registerId),
    registerSessionId: String(s.registerSessionId),
    register: (() => {
      const reg = s.register ?? s.session?.register ?? null;
      return reg ? { id: String(reg.id), code: reg.code, name: reg.name } : null;
    })(),
    documentNo: s.documentNo,
    customerId: s.customerId !== null && s.customerId !== undefined ? String(s.customerId) : null,
    customer: s.customer
      ? { id: String(s.customer.id), code: s.customer.code, name: s.customer.name, phone: s.customer.phone }
      : null,
    cashierAdminId: String(s.cashierAdminId),
    cashierNameSnapshot: s.cashierNameSnapshot,
    sellerNameSnapshot: s.sellerNameSnapshot,
    sellerGstinSnapshot: s.sellerGstinSnapshot,
    sellerAddressSnapshot: s.sellerAddressSnapshot,
    currencyCode: s.currencyCode,
    isTaxInclusive: s.isTaxInclusive,
    status: s.status,
    salesChannel: s.salesChannel ?? "COUNTER",
    serviceMode: s.serviceMode ?? null,
    packagingTotal: Number(s.packagingTotal ?? 0),
    externalOrderId: s.externalOrderId ?? null,
    externalChannelRef: s.externalChannelRef ?? null,
    subtotal: Number(s.subtotal),
    itemDiscountTotal: Number(s.itemDiscountTotal),
    invoiceDiscount: Number(s.invoiceDiscount),
    couponCode: s.couponCode ?? null,
    taxTotal: Number(s.taxTotal),
    roundOff: Number(s.roundOff),
    grandTotal: Number(s.grandTotal),
    paidTotal: Number(s.paidTotal),
    changeGiven: Number(s.changeGiven),
    occurredAt: s.occurredAt instanceof Date ? s.occurredAt.toISOString() : String(s.occurredAt),
    businessDate: formatIsoDateUtc(s.businessDate),
    items: (s.items ?? []).map((it: any) => ({
      id: String(it.id),
      productId: String(it.productId),
      menuItemId: it.menuItemId !== null && it.menuItemId !== undefined ? String(it.menuItemId) : null,
      skuSnapshot: it.skuSnapshot,
      nameSnapshot: it.nameSnapshot,
      hsnSnapshot: it.hsnSnapshot ?? null,
      unitSnapshot: it.unitSnapshot,
      quantity: Number(it.quantity),
      returnedQty: Number(it.returnedQty),
      unitPrice: Number(it.unitPrice),
      packagingCharge: Number(it.packagingCharge ?? 0),
      taxRate: Number(it.taxRate),
      discountAmount: Number(it.discountAmount),
      taxAmount: Number(it.taxAmount),
      lineTotal: Number(it.lineTotal),
      refundedAmount: Number(it.refundedAmount),
    })),
    payments: (s.payments ?? []).map((p: any) => ({
      id: String(p.id),
      method: p.method,
      status: p.status,
      amount: Number(p.amount),
      refundedAmount: Number(p.refundedAmount),
      referenceNo: p.referenceNo ?? null,
      receivedAt: p.receivedAt instanceof Date ? p.receivedAt.toISOString() : String(p.receivedAt),
    })),
  };
}

export function serializeSalesReturn(r: any) {
  return {
    id: String(r.id),
    storeId: String(r.storeId),
    store: r.store ? { id: String(r.store.id), code: r.store.code, name: r.store.name } : null,
    registerId: String(r.registerId),
    registerSessionId: String(r.registerSessionId),
    originalSaleId: String(r.originalSaleId),
    originalDocumentNo: r.originalSale?.documentNo ?? null,
    documentNo: r.documentNo,
    status: r.status,
    reason: r.reason,
    totalRefundAmount: Number(r.totalRefundAmount),
    processedByName: r.processedBy?.name ?? null,
    occurredAt: r.occurredAt instanceof Date ? r.occurredAt.toISOString() : String(r.occurredAt),
    businessDate: formatIsoDateUtc(r.businessDate),
    items: (r.items ?? []).map((it: any) => ({
      id: String(it.id),
      originalSaleItemId: String(it.originalSaleItemId),
      productId: String(it.productId),
      productName: it.product?.name ?? null,
      disposition: it.disposition,
      quantity: Number(it.quantity),
      refundAmount: Number(it.refundAmount),
    })),
    payments: (r.payments ?? []).map((p: any) => ({
      id: String(p.id),
      method: p.method,
      amount: Number(p.amount),
      referenceNo: p.referenceNo ?? null,
    })),
  };
}

type AuthActor = NonNullable<FastifyRequest["auth"]>;

/** Who may ring sales (or share) an already-open till session. */
async function assertCanRingOnOpenSession(
  tx: Prisma.TransactionClient,
  auth: AuthActor,
  session: { openedByAdminId: number; registerId: number; storeId: number; organizationId: number }
) {
  if (session.openedByAdminId === auth.adminId) return;
  if (auth.isOrgWide) return;
  if (
    auth.hasPermission("POS_REGISTER", "CREATE", session.storeId) ||
    auth.hasPermission("POS_REGISTER", "APPROVE", session.storeId)
  ) {
    return;
  }

  const [assignment, assignmentCount] = await Promise.all([
    tx.registerAssignment.findFirst({
      where: {
        organizationId: session.organizationId,
        storeId: session.storeId,
        registerId: session.registerId,
        adminId: auth.adminId,
        isActive: true,
        archivedAt: null,
      },
      select: { id: true },
    }),
    tx.registerAssignment.count({
      where: {
        organizationId: session.organizationId,
        storeId: session.storeId,
        registerId: session.registerId,
        isActive: true,
        archivedAt: null,
      },
    }),
  ]);

  // Assigned cashiers may ring on a shared open till; unassigned tills stay open to outlet cashiers.
  if (assignment || assignmentCount === 0) return;

  throw new PosServiceError(
    403,
    "FORBIDDEN",
    "Register session is owned by another cashier. Use a till you are assigned to, or ask a manager."
  );
}

export async function openRegisterSession(
  prisma: PrismaClient,
  request: FastifyRequest,
  params: {
    storeId: number;
    registerId: number;
    openingFloat: number;
    idempotencyKey: string;
  }
) {
  const auth = request.auth!;
  const fingerprint = computeRequestFingerprint({
    organizationId: auth.organizationId,
    scopeKey: `store:${params.storeId}`,
    operation: "OPEN_REGISTER_SESSION",
    actorAdminId: auth.adminId,
    payload: { registerId: params.registerId, openingFloat: params.openingFloat },
  });

  return prisma.$transaction(async (tx) => {
    const idem = await claimIdempotencyInTx(tx, {
      organizationId: auth.organizationId,
      storeId: params.storeId,
      scopeKey: `store:${params.storeId}`,
      operation: "OPEN_REGISTER_SESSION",
      idempotencyKey: params.idempotencyKey,
      requestHash: fingerprint,
      actorAdminId: auth.adminId,
    });
    if (!idem.claimed) {
      return { replayed: true, statusCode: idem.responseStatus, body: idem.responseBody };
    }

    const storeCtx = await loadStoreContextInTx(tx, auth.organizationId, params.storeId);
    const now = new Date();
    const businessDate = getOutletBusinessDate(now, storeCtx.store.timeZone, storeCtx.store.cutoffMinute);

    const register = await tx.register.findFirst({
      where: {
        id: params.registerId,
        organizationId: auth.organizationId,
        storeId: params.storeId,
        isActive: true,
        archivedAt: null,
      },
    });
    if (!register) {
      throw new PosServiceError(404, "REGISTER_NOT_FOUND", "Active POS register not found at this outlet");
    }

    const canBypassAssignment =
      auth.isOrgWide ||
      auth.hasPermission("POS_REGISTER", "CREATE", params.storeId) ||
      auth.hasPermission("POS_REGISTER", "APPROVE", params.storeId);
    if (!canBypassAssignment) {
      const [assignment, anyAssignments] = await Promise.all([
        tx.registerAssignment.findFirst({
          where: {
            organizationId: auth.organizationId,
            storeId: params.storeId,
            registerId: register.id,
            adminId: auth.adminId,
            isActive: true,
            archivedAt: null,
          },
        }),
        tx.registerAssignment.count({
          where: {
            organizationId: auth.organizationId,
            storeId: params.storeId,
            registerId: register.id,
            isActive: true,
            archivedAt: null,
          },
        }),
      ]);
      // Unassigned tills are open to any cashier with UPDATE at the outlet.
      // Once cashiers are assigned, only those assignees (or managers) may open.
      if (!assignment && anyAssignments > 0) {
        throw new PosServiceError(
          403,
          "REGISTER_NOT_ASSIGNED",
          `You are not assigned to billing counter ${register.code}. Ask a store manager to assign you.`
        );
      }
    }

    const floatCents = parseScaledDecimal(params.openingFloat, MONEY_SCALE, "openingFloat");

    let session;
    try {
      session = await tx.registerSession.create({
        data: {
          organizationId: auth.organizationId,
          storeId: params.storeId,
          registerId: register.id,
          openedByAdminId: auth.adminId,
          status: "OPEN",
          openingBusinessDate: businessDate,
          openedAt: now,
          openingFloat: formatScaledDecimal(floatCents, MONEY_SCALE),
          openIdempotencyKey: params.idempotencyKey,
        },
        include: {
          register: { select: { id: true, code: true, name: true } },
          openedBy: { select: { id: true, name: true } },
        },
      });
    } catch (err: any) {
      if (isUniqueViolation(err)) {
        throw new PosServiceError(
          409,
          "REGISTER_ALREADY_OPEN",
          "This register already has an open till session"
        );
      }
      throw err;
    }

    await recordAudit(tx, request, {
      storeId: params.storeId,
      resource: "POS_REGISTER",
      action: "UPDATE",
      entityType: "RegisterSession",
      entityId: session.id,
      summary: `Opened till ${register.code} with float ₹${formatScaledDecimal(floatCents, MONEY_SCALE)}`,
    });

    const responseBody = {
      success: true,
      message: "Register session opened",
      data: serializeSession(session),
    };
    await finalizeIdempotencyInTx(tx, idem.recordId, 201, responseBody);
    return { replayed: false, statusCode: 201, body: responseBody };
  });
}

export function serializeSession(s: any) {
  const openingFloat = Number(s.openingFloat);
  const cashSalesTotal = Number(s.cashSalesTotal);
  const cashRefundsTotal = Number(s.cashRefundsTotal);
  const paidInTotal = Number(s.paidInTotal);
  const paidOutTotal = Number(s.paidOutTotal);
  const liveDrawerCash = Number(
    (openingFloat + cashSalesTotal - cashRefundsTotal + paidInTotal - paidOutTotal).toFixed(2)
  );
  return {
    id: String(s.id),
    storeId: String(s.storeId),
    store: s.store ? { id: String(s.store.id), code: s.store.code, name: s.store.name } : undefined,
    registerId: String(s.registerId),
    register: s.register ? { id: String(s.register.id), code: s.register.code, name: s.register.name } : null,
    openedByAdminId: String(s.openedByAdminId),
    openedByName: s.openedBy?.name ?? null,
    closedByAdminId: s.closedByAdminId ? String(s.closedByAdminId) : null,
    closedByName: s.closedBy?.name ?? null,
    status: s.status,
    openingBusinessDate: formatIsoDateUtc(s.openingBusinessDate),
    closingBusinessDate: s.closingBusinessDate ? formatIsoDateUtc(s.closingBusinessDate) : null,
    openedAt: s.openedAt instanceof Date ? s.openedAt.toISOString() : String(s.openedAt),
    closedAt: s.closedAt ? s.closedAt.toISOString() : null,
    openingFloat,
    cashSalesTotal,
    cashRefundsTotal,
    paidInTotal,
    paidOutTotal,
    safeDropTotal: Number(s.safeDropTotal ?? 0),
    liveDrawerCash,
    expectedClosingCash: s.expectedClosingCash !== null ? Number(s.expectedClosingCash) : null,
    actualClosingCash: s.actualClosingCash !== null ? Number(s.actualClosingCash) : null,
    varianceAmount: s.varianceAmount !== null ? Number(s.varianceAmount) : null,
    closeNotes: s.closeNotes ?? null,
  };
}

export async function closeRegisterSession(
  prisma: PrismaClient,
  request: FastifyRequest,
  params: {
    storeId: number;
    sessionId: number;
    actualClosingCash: number;
    closeNotes?: string | null;
    forceClose: boolean;
    idempotencyKey: string;
  }
) {
  const auth = request.auth!;
  const fingerprint = computeRequestFingerprint({
    organizationId: auth.organizationId,
    scopeKey: `store:${params.storeId}`,
    operation: "CLOSE_REGISTER_SESSION",
    actorAdminId: auth.adminId,
    payload: {
      sessionId: params.sessionId,
      actualClosingCash: params.actualClosingCash,
      forceClose: params.forceClose,
    },
  });

  return prisma.$transaction(async (tx) => {
    const idem = await claimIdempotencyInTx(tx, {
      organizationId: auth.organizationId,
      storeId: params.storeId,
      scopeKey: `store:${params.storeId}`,
      operation: "CLOSE_REGISTER_SESSION",
      idempotencyKey: params.idempotencyKey,
      requestHash: fingerprint,
      actorAdminId: auth.adminId,
    });
    if (!idem.claimed) {
      return { replayed: true, statusCode: idem.responseStatus, body: idem.responseBody };
    }

    const lockedRows = await tx.$queryRaw<Array<{ id: number }>>`
      SELECT "id" FROM "RegisterSession"
      WHERE "id" = ${params.sessionId}
        AND "organizationId" = ${auth.organizationId}
        AND "storeId" = ${params.storeId}
      FOR UPDATE
    `;
    if (lockedRows.length === 0) {
      throw new PosServiceError(404, "SESSION_NOT_FOUND", "Register session not found");
    }

    const session = await tx.registerSession.findUniqueOrThrow({
      where: { id: params.sessionId },
      include: { register: { select: { id: true, code: true, name: true } } },
    });
    if (session.status !== "OPEN") {
      throw new PosServiceError(409, "REGISTER_SESSION_NOT_OPEN", "Register session is already closed");
    }

    const canApprove = auth.hasPermission("POS_REGISTER", "APPROVE", params.storeId);
    const canManageTills =
      auth.isOrgWide ||
      canApprove ||
      auth.hasPermission("POS_REGISTER", "CREATE", params.storeId);
    if (params.forceClose && !canApprove && !auth.isOrgWide) {
      throw new PosServiceError(403, "FORBIDDEN", "Only managers with pos_register.approve can force-close");
    }
    if (session.openedByAdminId !== auth.adminId && !canManageTills) {
      throw new PosServiceError(
        403,
        "FORBIDDEN",
        "Only the accountable cashier or an authorized manager can close this register"
      );
    }

    const storeCtx = await loadStoreContextInTx(tx, auth.organizationId, params.storeId);
    const now = new Date();
    const closingBusinessDate = getOutletBusinessDate(now, storeCtx.store.timeZone, storeCtx.store.cutoffMinute);

    const openingCents = prismaDecimalToScaled(session.openingFloat, MONEY_SCALE);
    const salesCents = prismaDecimalToScaled(session.cashSalesTotal, MONEY_SCALE);
    const refundsCents = prismaDecimalToScaled(session.cashRefundsTotal, MONEY_SCALE);
    const paidInCents = prismaDecimalToScaled(session.paidInTotal, MONEY_SCALE);
    const paidOutCents = prismaDecimalToScaled(session.paidOutTotal, MONEY_SCALE);

    const expectedCents = openingCents + salesCents - refundsCents + paidInCents - paidOutCents;
    const actualCents = parseScaledDecimal(params.actualClosingCash, MONEY_SCALE, "actualClosingCash");
    const varianceCents = actualCents - expectedCents;
    const notes = params.closeNotes?.trim() || null;

    if ((varianceCents !== 0n || params.forceClose) && !notes) {
      throw new PosServiceError(
        400,
        "CLOSE_NOTES_REQUIRED",
        "Close notes are required when cash variance is non-zero or force-closing"
      );
    }

    const updated = await tx.registerSession.update({
      where: { id: session.id },
      data: {
        status: params.forceClose ? "FORCE_CLOSED" : "CLOSED",
        closedByAdminId: auth.adminId,
        closedAt: now,
        closingBusinessDate,
        expectedClosingCash: formatScaledDecimal(expectedCents, MONEY_SCALE),
        actualClosingCash: formatScaledDecimal(actualCents, MONEY_SCALE),
        varianceAmount: formatScaledDecimal(varianceCents, MONEY_SCALE),
        closeNotes: notes,
        closeIdempotencyKey: params.idempotencyKey,
      },
      include: {
        register: { select: { id: true, code: true, name: true } },
        openedBy: { select: { id: true, name: true } },
      },
    });

    await recordAudit(tx, request, {
      storeId: params.storeId,
      resource: "POS_REGISTER",
      action: params.forceClose ? "APPROVE" : "UPDATE",
      entityType: "RegisterSession",
      entityId: updated.id,
      summary: `Closed till ${session.register.code} (expected ₹${formatScaledDecimal(expectedCents, MONEY_SCALE)}, actual ₹${formatScaledDecimal(actualCents, MONEY_SCALE)})`,
    });

    const responseBody = {
      success: true,
      message: "Register session closed",
      data: serializeSession(updated),
    };
    await finalizeIdempotencyInTx(tx, idem.recordId, 200, responseBody);
    return { replayed: false, statusCode: 200, body: responseBody };
  });
}

export async function postCashDrawerEvent(
  prisma: PrismaClient,
  request: FastifyRequest,
  params: {
    storeId: number;
    sessionId: number;
    eventType: "PAID_IN" | "PAID_OUT" | "SAFE_DROP";
    amount: number;
    reason: string;
    idempotencyKey: string;
  }
) {
  const auth = request.auth!;
  const fingerprint = computeRequestFingerprint({
    organizationId: auth.organizationId,
    scopeKey: `store:${params.storeId}`,
    operation: "CASH_DRAWER_EVENT",
    actorAdminId: auth.adminId,
    payload: { sessionId: params.sessionId, eventType: params.eventType, amount: params.amount },
  });

  return prisma.$transaction(async (tx) => {
    const idem = await claimIdempotencyInTx(tx, {
      organizationId: auth.organizationId,
      storeId: params.storeId,
      scopeKey: `store:${params.storeId}`,
      operation: "CASH_DRAWER_EVENT",
      idempotencyKey: params.idempotencyKey,
      requestHash: fingerprint,
      actorAdminId: auth.adminId,
    });
    if (!idem.claimed) {
      return { replayed: true, statusCode: idem.responseStatus, body: idem.responseBody };
    }

    const lockedRows = await tx.$queryRaw<Array<{ id: number }>>`
      SELECT "id" FROM "RegisterSession"
      WHERE "id" = ${params.sessionId}
        AND "organizationId" = ${auth.organizationId}
        AND "storeId" = ${params.storeId}
      FOR UPDATE
    `;
    if (lockedRows.length === 0) {
      throw new PosServiceError(404, "SESSION_NOT_FOUND", "Register session not found");
    }

    const session = await tx.registerSession.findUniqueOrThrow({ where: { id: params.sessionId } });
    if (session.status !== "OPEN") {
      throw new PosServiceError(409, "REGISTER_SESSION_NOT_OPEN", "Register session is not open");
    }

    const amountCents = parseScaledDecimal(params.amount, MONEY_SCALE, "amount");
    const drawerCashCents =
      prismaDecimalToScaled(session.openingFloat, MONEY_SCALE) +
      prismaDecimalToScaled(session.cashSalesTotal, MONEY_SCALE) -
      prismaDecimalToScaled(session.cashRefundsTotal, MONEY_SCALE) +
      prismaDecimalToScaled(session.paidInTotal, MONEY_SCALE) -
      prismaDecimalToScaled(session.paidOutTotal, MONEY_SCALE);

    if (params.eventType !== "PAID_IN" && drawerCashCents < amountCents) {
      throw new PosServiceError(
        409,
        "INSUFFICIENT_DRAWER_CASH",
        `Insufficient drawer cash (₹${formatScaledDecimal(drawerCashCents, MONEY_SCALE)} available)`
      );
    }

    const storeCtx = await loadStoreContextInTx(tx, auth.organizationId, params.storeId);
    const now = new Date();
    const businessDate = getOutletBusinessDate(now, storeCtx.store.timeZone, storeCtx.store.cutoffMinute);

    await tx.registerCashEvent.create({
      data: {
        organizationId: auth.organizationId,
        storeId: params.storeId,
        registerSessionId: session.id,
        eventType: params.eventType,
        amount: formatScaledDecimal(amountCents, MONEY_SCALE),
        reason: params.reason.trim(),
        actorAdminId: auth.adminId,
        idempotencyKey: params.idempotencyKey,
        occurredAt: now,
        businessDate,
      },
    });

    const updated = await tx.registerSession.update({
      where: { id: session.id },
      data:
        params.eventType === "PAID_IN"
          ? {
              paidInTotal: formatScaledDecimal(
                prismaDecimalToScaled(session.paidInTotal, MONEY_SCALE) + amountCents,
                MONEY_SCALE
              ),
            }
          : {
              paidOutTotal: formatScaledDecimal(
                prismaDecimalToScaled(session.paidOutTotal, MONEY_SCALE) + amountCents,
                MONEY_SCALE
              ),
            },
      include: {
        register: { select: { id: true, code: true, name: true } },
        openedBy: { select: { id: true, name: true } },
      },
    });

    await recordAudit(tx, request, {
      storeId: params.storeId,
      resource: "POS_REGISTER",
      action: "UPDATE",
      entityType: "RegisterSession",
      entityId: session.id,
      summary: `${params.eventType} ₹${formatScaledDecimal(amountCents, MONEY_SCALE)}: ${params.reason.trim()}`,
    });

    const responseBody = {
      success: true,
      message: "Cash drawer event recorded",
      data: serializeSession(updated),
    };
    await finalizeIdempotencyInTx(tx, idem.recordId, 201, responseBody);
    return { replayed: false, statusCode: 201, body: responseBody };
  });
}

async function computeOfferDiscountCentsInTx(
  tx: Prisma.TransactionClient | PrismaClient,
  params: {
    organizationId: number;
    storeId: number;
    couponCode: string;
    calendarDateStr: string;
    subtotalCents: bigint;
    lines: Array<{
      productId: number;
      categoryId: number;
      quantityMilli: bigint;
      unitPriceCents: bigint;
      lineGrossCents: bigint;
    }>;
  }
): Promise<{ offerId: number; code: string; name: string; discountCents: bigint }> {
  const offer = await tx.offer.findFirst({
    where: {
      organizationId: params.organizationId,
      code: params.couponCode.toUpperCase(),
      isActive: true,
      archivedAt: null,
    },
  });
  if (!offer) {
    throw new PosServiceError(404, "COUPON_NOT_FOUND", `Invalid or inactive coupon code ${params.couponCode}`);
  }
  if (offer.storeId !== null && offer.storeId !== params.storeId) {
    throw new PosServiceError(400, "COUPON_OUTLET_MISMATCH", `Coupon ${offer.code} is not valid at this outlet`);
  }

  const startStr = formatIsoDateUtc(offer.startDate);
  const endStr = formatIsoDateUtc(offer.endDate);
  if (params.calendarDateStr < startStr || params.calendarDateStr > endStr) {
    throw new PosServiceError(400, "COUPON_EXPIRED", `Coupon ${offer.code} is outside its validity dates`);
  }

  const minOrderCents = prismaDecimalToScaled(offer.minOrderAmount, MONEY_SCALE);
  if (params.subtotalCents < minOrderCents) {
    throw new PosServiceError(
      400,
      "COUPON_MIN_ORDER",
      `Minimum order ₹${formatScaledDecimal(minOrderCents, MONEY_SCALE)} required for ${offer.code}`
    );
  }

  const matchingLines = params.lines.filter((l) => {
    if (offer.scope === "ALL") return true;
    if (offer.scope === "CATEGORY") return l.categoryId === offer.categoryId;
    if (offer.scope === "PRODUCT") return l.productId === offer.productId;
    return false;
  });

  if (matchingLines.length === 0) {
    throw new PosServiceError(400, "COUPON_NOT_APPLICABLE", `No items in cart qualify for ${offer.code}`);
  }

  const eligibleGrossCents = matchingLines.reduce((acc, l) => acc + l.lineGrossCents, 0n);
  let discountCents = 0n;

  if (offer.type === "PERCENTAGE") {
    const pctScaled = prismaDecimalToScaled(offer.value, MONEY_SCALE); // e.g., 10.00 -> 1000
    discountCents = roundHalfUpDiv(eligibleGrossCents * pctScaled, 10000n);
  } else if (offer.type === "FIXED") {
    const fixedCents = prismaDecimalToScaled(offer.value, MONEY_SCALE);
    discountCents = fixedCents > eligibleGrossCents ? eligibleGrossCents : fixedCents;
  } else if (offer.type === "BOGO") {
    for (const l of matchingLines) {
      const wholePairs = l.quantityMilli / 2000n;
      if (wholePairs > 0n) {
        discountCents += wholePairs * l.unitPriceCents;
      }
    }
    if (discountCents > eligibleGrossCents) discountCents = eligibleGrossCents;
  }

  return {
    offerId: offer.id,
    code: offer.code,
    name: offer.name,
    discountCents,
  };
}

export async function validateCouponPreview(
  prisma: PrismaClient,
  params: {
    organizationId: number;
    storeId: number;
    couponCode: string;
    items: Array<{ productId: number; quantity: number }>;
  }
) {
  const store = await prisma.store.findFirst({
    where: { id: params.storeId, organizationId: params.organizationId, isActive: true, archivedAt: null },
  });
  if (!store) throw new PosServiceError(404, "STORE_NOT_FOUND", "Outlet not found");

  const tz = store.timezone || "Asia/Kolkata";
  const calDateStr = getOutletCalendarDateStr(new Date(), tz);
  const productIds = [...new Set(params.items.map((i) => i.productId))];
  const products = await prisma.product.findMany({
    where: { id: { in: productIds }, organizationId: params.organizationId, isActive: true },
    include: { storeProducts: { where: { storeId: params.storeId } } },
  });
  const productMap = new Map(products.map((p) => [p.id, p]));

  let subtotalCents = 0n;
  const lines = params.items.map((item) => {
    const prod = productMap.get(item.productId);
    if (!prod) throw new PosServiceError(404, "PRODUCT_NOT_FOUND", `Product ${item.productId} not found`);
    const qtyMilli = parseScaledDecimal(item.quantity, QTY_SCALE, "quantity");
    const sp = prod.storeProducts[0];
    const unitPriceCents = prismaDecimalToScaled(sp?.sellingPriceOverride ?? prod.sellingPrice, MONEY_SCALE);
    const lineGrossCents = roundHalfUpDiv(qtyMilli * unitPriceCents, 1000n);
    subtotalCents += lineGrossCents;
    return {
      productId: prod.id,
      categoryId: prod.categoryId,
      quantityMilli: qtyMilli,
      unitPriceCents,
      lineGrossCents,
    };
  });

  const result = await computeOfferDiscountCentsInTx(prisma, {
    organizationId: params.organizationId,
    storeId: params.storeId,
    couponCode: params.couponCode,
    calendarDateStr: calDateStr,
    subtotalCents,
    lines,
  });

  return {
    code: result.code,
    name: result.name,
    discountAmount: Number(formatScaledDecimal(result.discountCents, MONEY_SCALE)),
  };
}

export async function createPosSale(
  prisma: PrismaClient,
  request: FastifyRequest,
  params: {
    storeId: number;
    registerSessionId: number;
    customerId?: number | null;
    couponCode?: string | null;
    invoiceDiscount: number;
    items: Array<{
      productId: number;
      quantity: number;
      discountAmount?: number;
      unitPriceOverride?: number;
      menuItemId?: number;
      nameSnapshotOverride?: string;
      packagingCharge?: number;
    }>;
    payments: Array<{ method: TenderMethod; amount: number; referenceNo?: string | null }>;
    idempotencyKey: string;
    salesChannel?: "COUNTER" | "SWIGGY" | "ZOMATO";
    serviceMode?: "DINE_IN" | "TAKEAWAY" | "DELIVERY" | null;
    packagingTotal?: number;
    externalOrderId?: string | null;
    externalChannelRef?: string | null;
  }
) {
  const auth = request.auth!;
  const salesChannel = params.salesChannel ?? "COUNTER";
  const serviceMode = params.serviceMode ?? null;
  const packagingTotalCents = parseScaledDecimal(params.packagingTotal ?? 0, MONEY_SCALE, "packagingTotal");
  const fingerprint = computeRequestFingerprint({
    organizationId: auth.organizationId,
    scopeKey: `store:${params.storeId}`,
    operation: "POS_CHECKOUT",
    actorAdminId: auth.adminId,
    payload: {
      registerSessionId: params.registerSessionId,
      customerId: params.customerId ?? null,
      couponCode: params.couponCode ?? null,
      invoiceDiscount: params.invoiceDiscount,
      items: params.items,
      payments: params.payments,
      salesChannel,
      serviceMode,
      packagingTotal: params.packagingTotal ?? 0,
      externalOrderId: params.externalOrderId ?? null,
    },
  });

  return prisma.$transaction(async (tx) => {
    const idem = await claimIdempotencyInTx(tx, {
      organizationId: auth.organizationId,
      storeId: params.storeId,
      scopeKey: `store:${params.storeId}`,
      operation: "POS_CHECKOUT",
      idempotencyKey: params.idempotencyKey,
      requestHash: fingerprint,
      actorAdminId: auth.adminId,
    });
    if (!idem.claimed) {
      return { replayed: true, statusCode: idem.responseStatus, body: idem.responseBody };
    }

    // 1. Lock RegisterSession FOR UPDATE
    const lockedSessions = await tx.$queryRaw<Array<{ id: number }>>`
      SELECT "id" FROM "RegisterSession"
      WHERE "id" = ${params.registerSessionId}
        AND "organizationId" = ${auth.organizationId}
        AND "storeId" = ${params.storeId}
      FOR UPDATE
    `;
    if (lockedSessions.length === 0) {
      throw new PosServiceError(404, "SESSION_NOT_FOUND", "Register session not found at this outlet");
    }

    const session = await tx.registerSession.findUniqueOrThrow({ where: { id: params.registerSessionId } });
    if (session.status !== "OPEN") {
      throw new PosServiceError(409, "REGISTER_SESSION_NOT_OPEN", "Register session is not open");
    }

    await assertCanRingOnOpenSession(tx, auth, session);

    // 2. Store & Organization snapshot
    const storeCtx = await loadStoreContextInTx(tx, auth.organizationId, params.storeId);
    const [org, store] = await Promise.all([
      tx.organization.findUniqueOrThrow({ where: { id: auth.organizationId } }),
      tx.store.findUniqueOrThrow({ where: { id: params.storeId } }),
    ]);

    const now = new Date();
    const calDateStr = getOutletCalendarDateStr(now, storeCtx.store.timeZone);
    const businessDate = getOutletBusinessDate(now, storeCtx.store.timeZone, storeCtx.store.cutoffMinute);

    if (params.customerId) {
      const cust = await tx.customer.findFirst({
        where: { id: params.customerId, organizationId: auth.organizationId, isActive: true },
        select: { id: true },
      });
      if (!cust) throw new PosServiceError(404, "CUSTOMER_NOT_FOUND", "Customer not found");
    }

    // 3. Aggregate duplicate productIds & lock Product FOR SHARE
    const aggMap = new Map<
      number,
      {
        quantityMilli: bigint;
        itemDiscountCents: bigint;
        unitPriceOverrideCents: bigint | null;
        menuItemId: number | null;
        nameSnapshotOverride: string | null;
        packagingChargeCents: bigint;
      }
    >();
    for (const line of params.items) {
      const qtyMilli = parseScaledDecimal(line.quantity, QTY_SCALE, "quantity");
      const discCents = parseScaledDecimal(line.discountAmount ?? 0, MONEY_SCALE, "discountAmount");
      const overrideCents =
        line.unitPriceOverride !== undefined
          ? parseScaledDecimal(line.unitPriceOverride, MONEY_SCALE, "unitPriceOverride")
          : null;
      const packagingCents = parseScaledDecimal(line.packagingCharge ?? 0, MONEY_SCALE, "packagingCharge");
      const prev = aggMap.get(line.productId);
      if (prev) {
        if (
          (prev.unitPriceOverrideCents !== null || overrideCents !== null) &&
          prev.unitPriceOverrideCents !== overrideCents
        ) {
          throw new PosServiceError(
            400,
            "PRICE_OVERRIDE_CONFLICT",
            `Conflicting unit prices for product ${line.productId} in the same checkout`
          );
        }
        prev.quantityMilli += qtyMilli;
        prev.itemDiscountCents += discCents;
        prev.packagingChargeCents = packagingCents;
        if (line.menuItemId != null) prev.menuItemId = line.menuItemId;
        if (line.nameSnapshotOverride) prev.nameSnapshotOverride = line.nameSnapshotOverride;
      } else {
        aggMap.set(line.productId, {
          quantityMilli: qtyMilli,
          itemDiscountCents: discCents,
          unitPriceOverrideCents: overrideCents,
          menuItemId: line.menuItemId ?? null,
          nameSnapshotOverride: line.nameSnapshotOverride ?? null,
          packagingChargeCents: packagingCents,
        });
      }
    }

    const sortedProductIds = [...aggMap.keys()].sort((a, b) => a - b);
    await tx.$queryRaw`
      SELECT "id" FROM "Product"
      WHERE "organizationId" = ${auth.organizationId}
        AND "id" = ANY(${sortedProductIds}::int[])
      ORDER BY "id" ASC
      FOR SHARE
    `;

    const products = await tx.product.findMany({
      where: { organizationId: auth.organizationId, id: { in: sortedProductIds } },
      include: { storeProducts: { where: { storeId: params.storeId } } },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    let subtotalCents = 0n;
    let itemDiscountTotalCents = 0n;

    const preparedLines = sortedProductIds.map((pid) => {
      const prod = productMap.get(pid);
      if (!prod || !prod.isActive) {
        throw new PosServiceError(404, "PRODUCT_NOT_FOUND", `Active product ${pid} not found`);
      }
      const sp = prod.storeProducts[0];
      if (sp && !sp.isAvailable) {
        throw new PosServiceError(
          409,
          "PRODUCT_UNAVAILABLE_AT_OUTLET",
          `${prod.name} is disabled at ${store.code}`
        );
      }

      const agg = aggMap.get(pid)!;
      (() => { const v = validateProductQuantityScale(formatScaledDecimal(agg.quantityMilli, QTY_SCALE), prod); if (!v.ok) throw new PosServiceError(400, "INVALID_QTY", v.message); })()

      const catalogPriceCents = prismaDecimalToScaled(sp?.sellingPriceOverride ?? prod.sellingPrice, MONEY_SCALE);
      const unitPriceCents = agg.unitPriceOverrideCents ?? catalogPriceCents;
      const lineGrossCents = roundHalfUpDiv(agg.quantityMilli * unitPriceCents, 1000n);
      if (agg.itemDiscountCents > lineGrossCents) {
        throw new PosServiceError(400, "INVALID_DISCOUNT", `Item discount exceeds line amount for ${prod.name}`);
      }

      subtotalCents += lineGrossCents;
      itemDiscountTotalCents += agg.itemDiscountCents;

      return {
        product: prod,
        productId: pid,
        categoryId: prod.categoryId,
        quantityMilli: agg.quantityMilli,
        unitPriceCents,
        lineGrossCents,
        itemDiscountCents: agg.itemDiscountCents,
        taxRateScaled: prismaDecimalToScaled(prod.taxRate, MONEY_SCALE),
        menuItemId: agg.menuItemId,
        nameSnapshotOverride: agg.nameSnapshotOverride,
        packagingChargeCents: agg.packagingChargeCents,
      };
    });

    const netAfterItemDiscountCents = subtotalCents - itemDiscountTotalCents;
    let manualInvoiceDiscountCents = parseScaledDecimal(params.invoiceDiscount, MONEY_SCALE, "invoiceDiscount");
    let couponDiscountCents = 0n;
    let appliedCouponCode: string | null = null;

    if (params.couponCode) {
      const offerRes = await computeOfferDiscountCentsInTx(tx, {
        organizationId: auth.organizationId,
        storeId: params.storeId,
        couponCode: params.couponCode,
        calendarDateStr: calDateStr,
        subtotalCents,
        lines: preparedLines,
      });
      couponDiscountCents = offerRes.discountCents;
      appliedCouponCode = offerRes.code;
    }

    const totalInvoiceDiscountCents =
      manualInvoiceDiscountCents + couponDiscountCents > netAfterItemDiscountCents
        ? netAfterItemDiscountCents
        : manualInvoiceDiscountCents + couponDiscountCents;

    // Packaging is additive (not discounted) so marketplace/counter bags stay explicit on the invoice.
    const grandTotalCents = netAfterItemDiscountCents - totalInvoiceDiscountCents + packagingTotalCents;

    // Allocate invoice discount proportionally across lines & compute inclusive GST
    let remainingInvDisc = totalInvoiceDiscountCents;
    let taxTotalCents = 0n;

    const computedLines = preparedLines.map((line, idx) => {
      const lineAfterItemDisc = line.lineGrossCents - line.itemDiscountCents;
      let lineInvDisc = 0n;
      if (netAfterItemDiscountCents > 0n && totalInvoiceDiscountCents > 0n) {
        if (idx === preparedLines.length - 1) {
          lineInvDisc = remainingInvDisc;
        } else {
          lineInvDisc = roundHalfUpDiv(
            totalInvoiceDiscountCents * lineAfterItemDisc,
            netAfterItemDiscountCents
          );
          remainingInvDisc -= lineInvDisc;
        }
      }
      const lineTotalCents = lineAfterItemDisc - lineInvDisc;
      const lineTaxCents =
        line.taxRateScaled > 0n
          ? roundHalfUpDiv(lineTotalCents * line.taxRateScaled, 10000n + line.taxRateScaled)
          : 0n;
      taxTotalCents += lineTaxCents;
      return {
        ...line,
        totalLineDiscountCents: line.itemDiscountCents + lineInvDisc,
        lineTaxCents,
        lineTotalCents,
      };
    });

    // 4. Validate payments
    const tenderedPayments = params.payments.map((p) => ({
      method: p.method,
      amountCents: parseScaledDecimal(p.amount, MONEY_SCALE, "payment.amount"),
      referenceNo: p.referenceNo?.trim() || null,
    }));
    const totalTenderedCents = tenderedPayments.reduce((acc, p) => acc + p.amountCents, 0n);
    if (totalTenderedCents < grandTotalCents) {
      throw new PosServiceError(
        400,
        "INSUFFICIENT_PAYMENT",
        `Tendered ₹${formatScaledDecimal(totalTenderedCents, MONEY_SCALE)} is less than payable ₹${formatScaledDecimal(grandTotalCents, MONEY_SCALE)}`
      );
    }

    const changeGivenCents = totalTenderedCents - grandTotalCents;
    const cashTenderedCents = tenderedPayments
      .filter((p) => p.method === "CASH")
      .reduce((acc, p) => acc + p.amountCents, 0n);
    if (changeGivenCents > cashTenderedCents) {
      throw new PosServiceError(
        400,
        "INVALID_CHANGE",
        "Overpayment change cannot exceed cash tendered"
      );
    }

    // Cap recorded SalePayment rows so SUM(SalePayment.amount) === grandTotal
    let remainingToSettle = grandTotalCents;
    let cashNetCollectedCents = 0n;
    const settledPayments: Array<{ method: TenderMethod; amountCents: bigint; referenceNo: string | null }> = [];
    for (const p of tenderedPayments) {
      if (remainingToSettle <= 0n) break;
      const applied = p.amountCents > remainingToSettle ? remainingToSettle : p.amountCents;
      remainingToSettle -= applied;
      if (p.method === "CASH") cashNetCollectedCents += applied;
      settledPayments.push({ method: p.method, amountCents: applied, referenceNo: p.referenceNo });
    }

    // 5. Lock StockBalance & deduct FEFO StockBatches
    await tx.$queryRaw`
      SELECT "id" FROM "StockBalance"
      WHERE "storeId" = ${params.storeId}
        AND "productId" = ANY(${sortedProductIds}::int[])
      ORDER BY "productId" ASC
      FOR UPDATE
    `;

    const balances = await tx.stockBalance.findMany({
      where: { storeId: params.storeId, productId: { in: sortedProductIds } },
    });
    const balanceMap = new Map(balances.map((b) => [b.productId, b]));

    const { documentSequenceId, documentNo } = await allocateDocumentNumberInTx(tx, {
      organizationId: auth.organizationId,
      storeId: params.storeId,
      docType: "SALE_INVOICE",
      calendarDateStr: calDateStr,
    });

    const sellerAddress = [store.address, store.city, store.phone].filter(Boolean).join(", ");
    const sale = await tx.sale.create({
      data: {
        organizationId: auth.organizationId,
        storeId: params.storeId,
        registerId: session.registerId,
        registerSessionId: session.id,
        documentSequenceId,
        documentNo,
        customerId: params.customerId ?? null,
        cashierAdminId: auth.adminId,
        cashierNameSnapshot: auth.name,
        sellerNameSnapshot: org.name,
        sellerGstinSnapshot: store.gstin ?? org.gstin ?? null,
        sellerAddressSnapshot: sellerAddress,
        currencyCode: org.currency || "INR",
        isTaxInclusive: true,
        status: "COMPLETED",
        salesChannel,
        serviceMode,
        packagingTotal: formatScaledDecimal(packagingTotalCents, MONEY_SCALE),
        externalOrderId: params.externalOrderId ?? null,
        externalChannelRef: params.externalChannelRef ?? null,
        subtotal: formatScaledDecimal(subtotalCents, MONEY_SCALE),
        itemDiscountTotal: formatScaledDecimal(itemDiscountTotalCents, MONEY_SCALE),
        invoiceDiscount: formatScaledDecimal(totalInvoiceDiscountCents, MONEY_SCALE),
        couponCode: appliedCouponCode,
        taxTotal: formatScaledDecimal(taxTotalCents, MONEY_SCALE),
        roundOff: "0.00",
        grandTotal: formatScaledDecimal(grandTotalCents, MONEY_SCALE),
        paidTotal: formatScaledDecimal(grandTotalCents, MONEY_SCALE),
        changeGiven: formatScaledDecimal(changeGivenCents, MONEY_SCALE),
        idempotencyKey: params.idempotencyKey,
        occurredAt: now,
        businessDate,
      },
    });

    for (const line of computedLines) {
      const bal = balanceMap.get(line.productId);
      if (!bal) {
        throw new PosServiceError(409, "INSUFFICIENT_STOCK", `No stock balance for ${line.product.name}`);
      }
      const prevOnHandMilli = prismaDecimalToScaled(bal.onHandQty, QTY_SCALE);
      const reservedMilli = prismaDecimalToScaled(bal.reservedQty, QTY_SCALE);
      const avgCost4 = prismaDecimalToScaled(bal.averageCost, COST_SCALE);

      const saleItem = await tx.saleItem.create({
        data: {
          organizationId: auth.organizationId,
          storeId: params.storeId,
          saleId: sale.id,
          productId: line.productId,
          menuItemId: line.menuItemId,
          skuSnapshot: line.product.sku,
          nameSnapshot: line.nameSnapshotOverride ?? line.product.name,
          hsnSnapshot: line.product.hsnCode ?? null,
          unitSnapshot: line.product.baseUnit,
          quantity: formatScaledDecimal(line.quantityMilli, QTY_SCALE),
          unitPrice: formatScaledDecimal(line.unitPriceCents, MONEY_SCALE),
          packagingCharge: formatScaledDecimal(line.packagingChargeCents, MONEY_SCALE),
          taxRate: formatScaledDecimal(line.taxRateScaled, MONEY_SCALE),
          discountAmount: formatScaledDecimal(line.totalLineDiscountCents, MONEY_SCALE),
          taxAmount: formatScaledDecimal(line.lineTaxCents, MONEY_SCALE),
          lineTotal: formatScaledDecimal(line.lineTotalCents, MONEY_SCALE),
        },
      });

      let runningOnHand = prevOnHandMilli;
      if (line.product.trackBatches) {
        const lots = await tx.$queryRaw<
          Array<{
            id: number;
            remainingQty: any;
            costPrice: any;
            expiryDate: Date | null;
          }>
        >`
          SELECT "id", "remainingQty", "costPrice", "expiryDate"
          FROM "StockBatch"
          WHERE "storeId" = ${params.storeId}
            AND "productId" = ${line.productId}
            AND "status" = 'ACTIVE'
            AND "remainingQty" > 0
            AND ("expiryDate" IS NULL OR "expiryDate" > ${calDateStr}::date)
          ORDER BY "expiryDate" ASC NULLS LAST, "receivedAt" ASC, "id" ASC
          FOR UPDATE
        `;

        let neededMilli = line.quantityMilli;
        const sellableSum = lots.reduce(
          (acc, l) => acc + prismaDecimalToScaled(l.remainingQty, QTY_SCALE),
          0n
        );
        if (sellableSum - reservedMilli < neededMilli) {
          throw new PosServiceError(
            409,
            "INSUFFICIENT_STOCK",
            `Insufficient unexpired sellable stock for ${line.product.name}`
          );
        }

        for (const lot of lots) {
          if (neededMilli <= 0n) break;
          const lotRem = prismaDecimalToScaled(lot.remainingQty, QTY_SCALE);
          const takeMilli = lotRem >= neededMilli ? neededMilli : lotRem;
          const newLotRem = lotRem - takeMilli;
          const lotCost4 = prismaDecimalToScaled(lot.costPrice, COST_SCALE);

          await tx.stockBatch.update({
            where: { id: lot.id },
            data: {
              remainingQty: formatScaledDecimal(newLotRem, QTY_SCALE),
              status: newLotRem === 0n ? "DEPLETED" : "ACTIVE",
            },
          });

          const nextOnHand = runningOnHand - takeMilli;
          const mv = await tx.stockMovement.create({
            data: {
              organizationId: auth.organizationId,
              storeId: params.storeId,
              productId: line.productId,
              batchId: lot.id,
              movementType: "SALE",
              previousQty: formatScaledDecimal(runningOnHand, QTY_SCALE),
              movementQty: formatScaledDecimal(-takeMilli, QTY_SCALE),
              updatedQty: formatScaledDecimal(nextOnHand, QTY_SCALE),
              batchPreviousQty: formatScaledDecimal(lotRem, QTY_SCALE),
              batchUpdatedQty: formatScaledDecimal(newLotRem, QTY_SCALE),
              unitCost: formatScaledDecimal(lotCost4, COST_SCALE),
              reason: `POS Sale ${documentNo}`,
              referenceType: "POS_SALE",
              referenceId: String(sale.id),
              referenceNo: documentNo,
              idempotencyKey: params.idempotencyKey,
              actorAdminId: auth.adminId,
              actorName: auth.name,
              occurredAt: now,
              businessDate,
            },
          });

          await tx.saleItemBatchAllocation.create({
            data: {
              organizationId: auth.organizationId,
              storeId: params.storeId,
              saleId: sale.id,
              saleItemId: saleItem.id,
              productId: line.productId,
              batchId: lot.id,
              stockMovementId: mv.id,
              allocatedQty: formatScaledDecimal(takeMilli, QTY_SCALE),
              unitCost: formatScaledDecimal(lotCost4, COST_SCALE),
            },
          });

          runningOnHand = nextOnHand;
          neededMilli -= takeMilli;
        }
      } else {
        if (prevOnHandMilli - reservedMilli < line.quantityMilli) {
          throw new PosServiceError(
            409,
            "INSUFFICIENT_STOCK",
            `Insufficient sellable stock for ${line.product.name}`
          );
        }
        const nextOnHand = runningOnHand - line.quantityMilli;
        const mv = await tx.stockMovement.create({
          data: {
            organizationId: auth.organizationId,
            storeId: params.storeId,
            productId: line.productId,
            movementType: "SALE",
            previousQty: formatScaledDecimal(runningOnHand, QTY_SCALE),
            movementQty: formatScaledDecimal(-line.quantityMilli, QTY_SCALE),
            updatedQty: formatScaledDecimal(nextOnHand, QTY_SCALE),
            unitCost: formatScaledDecimal(avgCost4, COST_SCALE),
            reason: `POS Sale ${documentNo}`,
            referenceType: "POS_SALE",
            referenceId: String(sale.id),
            referenceNo: documentNo,
            idempotencyKey: params.idempotencyKey,
            actorAdminId: auth.adminId,
            actorName: auth.name,
            occurredAt: now,
            businessDate,
          },
        });

        await tx.saleItemBatchAllocation.create({
          data: {
            organizationId: auth.organizationId,
            storeId: params.storeId,
            saleId: sale.id,
            saleItemId: saleItem.id,
            productId: line.productId,
            batchId: null,
            stockMovementId: mv.id,
            allocatedQty: formatScaledDecimal(line.quantityMilli, QTY_SCALE),
            unitCost: formatScaledDecimal(avgCost4, COST_SCALE),
          },
        });
        runningOnHand = nextOnHand;
      }

      await tx.stockBalance.update({
        where: { id: bal.id },
        data: {
          onHandQty: formatScaledDecimal(runningOnHand, QTY_SCALE),
          version: { increment: 1 },
          lastMovementAt: now,
        },
      });
    }

    for (const p of settledPayments) {
      await tx.salePayment.create({
        data: {
          organizationId: auth.organizationId,
          storeId: params.storeId,
          saleId: sale.id,
          method: p.method,
          status: "CAPTURED",
          amount: formatScaledDecimal(p.amountCents, MONEY_SCALE),
          referenceNo: p.referenceNo,
          receivedAt: now,
        },
      });
    }

    if (cashNetCollectedCents > 0n) {
      await tx.registerSession.update({
        where: { id: session.id },
        data: {
          cashSalesTotal: formatScaledDecimal(
            prismaDecimalToScaled(session.cashSalesTotal, MONEY_SCALE) + cashNetCollectedCents,
            MONEY_SCALE
          ),
        },
      });
    }

    const fullSale = await tx.sale.findUniqueOrThrow({
      where: { id: sale.id },
      include: {
        store: { select: { id: true, code: true, name: true, city: true } },
        session: { include: { register: { select: { id: true, code: true, name: true } } } },
        customer: { select: { id: true, code: true, name: true, phone: true } },
        items: { orderBy: { id: "asc" } },
        payments: { orderBy: { id: "asc" } },
      },
    });

    await recordAudit(tx, request, {
      storeId: params.storeId,
      resource: "SALE",
      action: "CREATE",
      entityType: "Sale",
      entityId: String(sale.id),
      summary: `Issued POS invoice ${documentNo} (₹${formatScaledDecimal(grandTotalCents, MONEY_SCALE)})`,
    });

    const responseBody = {
      success: true,
      message: "Sale completed",
      data: serializeSale(fullSale),
    };
    await finalizeIdempotencyInTx(tx, idem.recordId, 201, responseBody);
    return { replayed: false, statusCode: 201, body: responseBody };
  });
}

export async function createPosReturn(
  prisma: PrismaClient,
  request: FastifyRequest,
  params: {
    storeId: number;
    registerSessionId: number;
    originalSaleId: number;
    reason: string;
    items: Array<{
      originalSaleItemId: number;
      quantity: number;
      disposition: "RESTOCKABLE" | "DAMAGED_DISPOSE" | "EXPIRED_DISPOSE";
    }>;
    refundMethod?: TenderMethod;
    referenceNo?: string | null;
    idempotencyKey: string;
  }
) {
  const auth = request.auth!;
  const fingerprint = computeRequestFingerprint({
    organizationId: auth.organizationId,
    scopeKey: `store:${params.storeId}`,
    operation: "POS_RETURN",
    actorAdminId: auth.adminId,
    payload: {
      registerSessionId: params.registerSessionId,
      originalSaleId: params.originalSaleId,
      items: params.items,
      refundMethod: params.refundMethod ?? null,
    },
  });

  return prisma.$transaction(async (tx) => {
    const idem = await claimIdempotencyInTx(tx, {
      organizationId: auth.organizationId,
      storeId: params.storeId,
      scopeKey: `store:${params.storeId}`,
      operation: "POS_RETURN",
      idempotencyKey: params.idempotencyKey,
      requestHash: fingerprint,
      actorAdminId: auth.adminId,
    });
    if (!idem.claimed) {
      return { replayed: true, statusCode: idem.responseStatus, body: idem.responseBody };
    }

    // 1. Lock RegisterSession FOR UPDATE
    const lockedSessions = await tx.$queryRaw<Array<{ id: number }>>`
      SELECT "id" FROM "RegisterSession"
      WHERE "id" = ${params.registerSessionId}
        AND "organizationId" = ${auth.organizationId}
        AND "storeId" = ${params.storeId}
      FOR UPDATE
    `;
    if (lockedSessions.length === 0) {
      throw new PosServiceError(404, "SESSION_NOT_FOUND", "Register session not found");
    }
    const session = await tx.registerSession.findUniqueOrThrow({ where: { id: params.registerSessionId } });
    if (session.status !== "OPEN") {
      throw new PosServiceError(409, "REGISTER_SESSION_NOT_OPEN", "Register session is not open");
    }

    // 2. Lock original Sale + children
    const lockedSales = await tx.$queryRaw<Array<{ id: bigint }>>`
      SELECT "id" FROM "Sale"
      WHERE "id" = ${BigInt(params.originalSaleId)}
        AND "organizationId" = ${auth.organizationId}
        AND "storeId" = ${params.storeId}
      FOR UPDATE
    `;
    if (lockedSales.length === 0) {
      throw new PosServiceError(404, "SALE_NOT_FOUND", "Original sale not found at this outlet");
    }

    const origSale = await tx.sale.findUniqueOrThrow({
      where: { id: BigInt(params.originalSaleId) },
      include: {
        items: { orderBy: { id: "asc" }, include: { product: true } },
        allocations: { orderBy: { id: "asc" } },
        payments: { orderBy: { id: "asc" } },
      },
    });

    const storeCtx = await loadStoreContextInTx(tx, auth.organizationId, params.storeId);
    const now = new Date();
    const calDateStr = getOutletCalendarDateStr(now, storeCtx.store.timeZone);
    const businessDate = getOutletBusinessDate(now, storeCtx.store.timeZone, storeCtx.store.cutoffMinute);

    const saleItemMap = new Map(origSale.items.map((it) => [String(it.id), it]));

    let totalRefundCents = 0n;
    const preparedReturnItems: Array<{
      saleItem: (typeof origSale.items)[number];
      returnQtyMilli: bigint;
      lineRefundCents: bigint;
      disposition: "RESTOCKABLE" | "DAMAGED_DISPOSE" | "EXPIRED_DISPOSE";
    }> = [];

    for (const reqItem of params.items) {
      const saleItem = saleItemMap.get(String(reqItem.originalSaleItemId));
      if (!saleItem) {
        throw new PosServiceError(404, "SALE_ITEM_NOT_FOUND", "Original sale item not found");
      }
      const returnQtyMilli = parseScaledDecimal(reqItem.quantity, QTY_SCALE, "quantity");
      (() => { const v = validateProductQuantityScale(formatScaledDecimal(returnQtyMilli, QTY_SCALE), saleItem.product); if (!v.ok) throw new PosServiceError(400, "INVALID_QTY", v.message); })()

      const origQtyMilli = prismaDecimalToScaled(saleItem.quantity, QTY_SCALE);
      const prevRetMilli = prismaDecimalToScaled(saleItem.returnedQty, QTY_SCALE);
      if (prevRetMilli + returnQtyMilli > origQtyMilli) {
        throw new PosServiceError(
          409,
          "EXCESS_RETURN_QUANTITY",
          `Return quantity exceeds remaining quantity for ${saleItem.nameSnapshot}`
        );
      }

      const itemNetCapCents =
        prismaDecimalToScaled(saleItem.lineTotal, MONEY_SCALE) +
        prismaDecimalToScaled(saleItem.allocatedRoundOff, MONEY_SCALE);
      const prevRefundedCents = prismaDecimalToScaled(saleItem.refundedAmount, MONEY_SCALE);
      const newCumulativeQty = prevRetMilli + returnQtyMilli;
      const targetCumulativeRefund = roundHalfUpDiv(itemNetCapCents * newCumulativeQty, origQtyMilli);
      const lineRefundCents = targetCumulativeRefund - prevRefundedCents;

      await tx.saleItem.update({
        where: { id: saleItem.id },
        data: {
          returnedQty: formatScaledDecimal(newCumulativeQty, QTY_SCALE),
          refundedAmount: formatScaledDecimal(targetCumulativeRefund, MONEY_SCALE),
        },
      });

      totalRefundCents += lineRefundCents;
      preparedReturnItems.push({
        saleItem,
        returnQtyMilli,
        lineRefundCents,
        disposition: reqItem.disposition,
      });
    }

    if (totalRefundCents <= 0n) {
      throw new PosServiceError(400, "INVALID_REFUND", "Total refund amount must be greater than zero");
    }

    // Allocate ReturnPayments across original SalePayments
    let remainingRefundToPay = totalRefundCents;
    let cashRefundCents = 0n;
    const refundPlan: Array<{
      originalSalePaymentId: bigint;
      method: TenderMethod;
      amountCents: bigint;
    }> = [];

    const preferredPayments = params.refundMethod
      ? [
          ...origSale.payments.filter((p) => p.method === params.refundMethod),
          ...origSale.payments.filter((p) => p.method !== params.refundMethod),
        ]
      : origSale.payments;

    for (const p of preferredPayments) {
      if (remainingRefundToPay <= 0n) break;
      const cap =
        prismaDecimalToScaled(p.amount, MONEY_SCALE) -
        prismaDecimalToScaled(p.refundedAmount, MONEY_SCALE);
      if (cap <= 0n) continue;
      const take = cap >= remainingRefundToPay ? remainingRefundToPay : cap;
      remainingRefundToPay -= take;
      if (p.method === "CASH") cashRefundCents += take;
      refundPlan.push({ originalSalePaymentId: p.id, method: p.method, amountCents: take });
    }

    if (remainingRefundToPay > 0n) {
      throw new PosServiceError(409, "EXCESS_TENDER_REFUND", "Refund exceeds remaining captured payments");
    }

    if (cashRefundCents > 0n) {
      const drawerCash =
        prismaDecimalToScaled(session.openingFloat, MONEY_SCALE) +
        prismaDecimalToScaled(session.cashSalesTotal, MONEY_SCALE) -
        prismaDecimalToScaled(session.cashRefundsTotal, MONEY_SCALE) +
        prismaDecimalToScaled(session.paidInTotal, MONEY_SCALE) -
        prismaDecimalToScaled(session.paidOutTotal, MONEY_SCALE);
      if (drawerCash < cashRefundCents) {
        throw new PosServiceError(
          409,
          "INSUFFICIENT_DRAWER_CASH",
          `Insufficient drawer cash (₹${formatScaledDecimal(drawerCash, MONEY_SCALE)} available)`
        );
      }
    }

    const { documentSequenceId, documentNo } = await allocateDocumentNumberInTx(tx, {
      organizationId: auth.organizationId,
      storeId: params.storeId,
      docType: "SALES_RETURN",
      calendarDateStr: calDateStr,
    });

    const salesReturn = await tx.salesReturn.create({
      data: {
        organizationId: auth.organizationId,
        storeId: params.storeId,
        registerId: session.registerId,
        registerSessionId: session.id,
        originalSaleId: origSale.id,
        documentSequenceId,
        documentNo,
        sellerNameSnapshot: origSale.sellerNameSnapshot,
        sellerGstinSnapshot: origSale.sellerGstinSnapshot,
        sellerAddressSnapshot: origSale.sellerAddressSnapshot,
        currencyCode: origSale.currencyCode,
        isTaxInclusive: origSale.isTaxInclusive,
        processedByAdminId: auth.adminId,
        status: "COMPLETED",
        reason: params.reason.trim(),
        totalRefundAmount: formatScaledDecimal(totalRefundCents, MONEY_SCALE),
        idempotencyKey: params.idempotencyKey,
        occurredAt: now,
        businessDate,
      },
    });

    for (const rItem of preparedReturnItems) {
      const itemAllocs = origSale.allocations.filter((a) => a.saleItemId === rItem.saleItem.id);
      let remQty = rItem.returnQtyMilli;
      let remRefund = rItem.lineRefundCents;

      for (const alloc of itemAllocs) {
        if (remQty <= 0n) break;
        const allocQty = prismaDecimalToScaled(alloc.allocatedQty, QTY_SCALE);
        const allocRet = prismaDecimalToScaled(alloc.returnedQty, QTY_SCALE);
        const availToReturn = allocQty - allocRet;
        if (availToReturn <= 0n) continue;

        const takeQty = availToReturn >= remQty ? remQty : availToReturn;
        const partRefund =
          takeQty === remQty
            ? remRefund
            : roundHalfUpDiv(rItem.lineRefundCents * takeQty, rItem.returnQtyMilli);
        remQty -= takeQty;
        remRefund -= partRefund;

        await tx.saleItemBatchAllocation.update({
          where: { id: alloc.id },
          data: { returnedQty: formatScaledDecimal(allocRet + takeQty, QTY_SCALE) },
        });

        let restockMovementId: bigint | null = null;
        if (rItem.disposition === "RESTOCKABLE") {
          const bal = await tx.stockBalance.findFirstOrThrow({
            where: { storeId: params.storeId, productId: rItem.saleItem.productId },
          });
          const prevBalMilli = prismaDecimalToScaled(bal.onHandQty, QTY_SCALE);
          const avgCost4 = prismaDecimalToScaled(bal.averageCost, COST_SCALE);
          const allocCost4 = prismaDecimalToScaled(alloc.unitCost, COST_SCALE);
          const nextBalMilli = prevBalMilli + takeQty;
          const nextAvgCost4 = blendWeightedCost4(prevBalMilli, avgCost4, takeQty, allocCost4);

          let batchPrev: bigint | null = null;
          let batchNext: bigint | null = null;
          if (alloc.batchId !== null) {
            const batch = await tx.stockBatch.findUniqueOrThrow({ where: { id: alloc.batchId } });
            const expStr = batch.expiryDate ? formatIsoDateUtc(batch.expiryDate) : null;
            if (batch.status === "QUARANTINED" || (expStr && expStr <= calDateStr)) {
              throw new PosServiceError(
                409,
                "RETURN_LOT_NOT_ELIGIBLE_FOR_RESTOCK",
                `Lot ${batch.batchNumber} is expired or quarantined and cannot be restocked`
              );
            }
            batchPrev = prismaDecimalToScaled(batch.remainingQty, QTY_SCALE);
            batchNext = batchPrev + takeQty;
            await tx.stockBatch.update({
              where: { id: batch.id },
              data: {
                remainingQty: formatScaledDecimal(batchNext, QTY_SCALE),
                status: "ACTIVE",
              },
            });
          }

          const mv = await tx.stockMovement.create({
            data: {
              organizationId: auth.organizationId,
              storeId: params.storeId,
              productId: rItem.saleItem.productId,
              batchId: alloc.batchId,
              movementType: "RETURN_IN",
              previousQty: formatScaledDecimal(prevBalMilli, QTY_SCALE),
              movementQty: formatScaledDecimal(takeQty, QTY_SCALE),
              updatedQty: formatScaledDecimal(nextBalMilli, QTY_SCALE),
              batchPreviousQty: batchPrev !== null ? formatScaledDecimal(batchPrev, QTY_SCALE) : null,
              batchUpdatedQty: batchNext !== null ? formatScaledDecimal(batchNext, QTY_SCALE) : null,
              unitCost: formatScaledDecimal(allocCost4, COST_SCALE),
              reason: `POS Return ${documentNo}: ${params.reason.trim()}`,
              referenceType: "SALES_RETURN",
              referenceId: String(salesReturn.id),
              referenceNo: documentNo,
              idempotencyKey: params.idempotencyKey,
              actorAdminId: auth.adminId,
              actorName: auth.name,
              occurredAt: now,
              businessDate,
            },
          });
          restockMovementId = mv.id;

          await tx.stockBalance.update({
            where: { id: bal.id },
            data: {
              onHandQty: formatScaledDecimal(nextBalMilli, QTY_SCALE),
              averageCost: formatScaledDecimal(nextAvgCost4, COST_SCALE),
              version: { increment: 1 },
              lastMovementAt: now,
            },
          });
        }

        await tx.salesReturnItem.create({
          data: {
            organizationId: auth.organizationId,
            storeId: params.storeId,
            salesReturnId: salesReturn.id,
            originalSaleId: origSale.id,
            originalSaleItemId: rItem.saleItem.id,
            originalAllocationId: alloc.id,
            productId: rItem.saleItem.productId,
            disposition: rItem.disposition,
            batchId: alloc.batchId,
            stockMovementId: restockMovementId,
            quantity: formatScaledDecimal(takeQty, QTY_SCALE),
            refundAmount: formatScaledDecimal(partRefund, MONEY_SCALE),
          },
        });
      }
    }

    for (const rp of refundPlan) {
      const origPay = origSale.payments.find((p) => p.id === rp.originalSalePaymentId)!;
      await tx.salePayment.update({
        where: { id: origPay.id },
        data: {
          refundedAmount: formatScaledDecimal(
            prismaDecimalToScaled(origPay.refundedAmount, MONEY_SCALE) + rp.amountCents,
            MONEY_SCALE
          ),
        },
      });
      await tx.returnPayment.create({
        data: {
          organizationId: auth.organizationId,
          storeId: params.storeId,
          salesReturnId: salesReturn.id,
          originalSaleId: origSale.id,
          originalSalePaymentId: origPay.id,
          registerSessionId: session.id,
          method: rp.method,
          amount: formatScaledDecimal(rp.amountCents, MONEY_SCALE),
          referenceNo: params.referenceNo?.trim() || null,
          refundedAt: now,
        },
      });
    }

    if (cashRefundCents > 0n) {
      await tx.registerSession.update({
        where: { id: session.id },
        data: {
          cashRefundsTotal: formatScaledDecimal(
            prismaDecimalToScaled(session.cashRefundsTotal, MONEY_SCALE) + cashRefundCents,
            MONEY_SCALE
          ),
        },
      });
    }

    const updatedItems = await tx.saleItem.findMany({ where: { saleId: origSale.id } });
    const allReturned = updatedItems.every(
      (it) => prismaDecimalToScaled(it.returnedQty, QTY_SCALE) >= prismaDecimalToScaled(it.quantity, QTY_SCALE)
    );
    await tx.sale.update({
      where: { id: origSale.id },
      data: { status: allReturned ? "RETURNED" : "PARTIAL_RETURN" },
    });

    const fullReturn = await tx.salesReturn.findUniqueOrThrow({
      where: { id: salesReturn.id },
      include: {
        store: { select: { id: true, code: true, name: true } },
        originalSale: { select: { documentNo: true } },
        processedBy: { select: { name: true } },
        items: { include: { product: { select: { name: true } } } },
        payments: true,
      },
    });

    await recordAudit(tx, request, {
      storeId: params.storeId,
      resource: "RETURN",
      action: "APPROVE",
      entityType: "SalesReturn",
      entityId: String(salesReturn.id),
      summary: `Processed return ${documentNo} against ${origSale.documentNo} (₹${formatScaledDecimal(totalRefundCents, MONEY_SCALE)})`,
    });

    const responseBody = {
      success: true,
      message: "Sales return processed",
      data: serializeSalesReturn(fullReturn),
    };
    await finalizeIdempotencyInTx(tx, idem.recordId, 201, responseBody);
    return { replayed: false, statusCode: 201, body: responseBody };
  });
}
