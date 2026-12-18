import crypto from "crypto";
import { Prisma } from "../../../generated/prisma/client.js";

export class InventoryHttpError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "InventoryHttpError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

function canonicalize(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sortedKeys = Object.keys(record).sort();
    const out: Record<string, unknown> = {};
    for (const k of sortedKeys) {
      const v = record[k];
      if (v !== undefined) {
        out[k] = canonicalize(v);
      }
    }
    return out;
  }
  return value;
}

export function computeRequestFingerprint(input: {
  organizationId: number;
  scopeKey: string;
  operation: string;
  actorAdminId: number;
  payload: unknown;
}): string {
  const canonical = JSON.stringify(canonicalize(input));
  return crypto.createHash("sha256").update(canonical).digest("hex");
}

export type ClaimResult =
  | { claimed: true; recordId: bigint }
  | { claimed: false; responseStatus: number; responseBody: unknown };

/**
 * Claim-first transactional idempotency check.
 * Must run INSIDE the database transaction BEFORE inspecting mutable stock or taking balance locks.
 */
export async function claimIdempotencyInTx(
  tx: Prisma.TransactionClient,
  params: {
    organizationId: number;
    storeId: number | null;
    scopeKey: string;
    operation: string;
    idempotencyKey: string;
    requestHash: string;
    actorAdminId: number;
  }
): Promise<ClaimResult> {
  const inserted = await tx.$queryRaw<Array<{ id: bigint }>>`
    INSERT INTO "IdempotencyRecord" (
      "organizationId",
      "storeId",
      "scopeKey",
      "operation",
      "idempotencyKey",
      "requestHash",
      "actorAdminId"
    )
    VALUES (
      ${params.organizationId},
      ${params.storeId},
      ${params.scopeKey},
      ${params.operation},
      ${params.idempotencyKey},
      ${params.requestHash},
      ${params.actorAdminId}
    )
    ON CONFLICT ("organizationId", "scopeKey", "operation", "idempotencyKey")
    DO NOTHING
    RETURNING "id"
  `;

  if (inserted.length > 0) {
    return { claimed: true, recordId: inserted[0].id };
  }

  const existing = await tx.idempotencyRecord.findUnique({
    where: {
      organizationId_scopeKey_operation_idempotencyKey: {
        organizationId: params.organizationId,
        scopeKey: params.scopeKey,
        operation: params.operation,
        idempotencyKey: params.idempotencyKey,
      },
    },
    select: {
      requestHash: true,
      responseStatus: true,
      responseBody: true,
    },
  });

  if (!existing) {
    throw new InventoryHttpError(
      409,
      "IDEMPOTENCY_KEY_CONFLICT",
      "Idempotency key state could not be resolved safely"
    );
  }

  if (existing.requestHash !== params.requestHash) {
    throw new InventoryHttpError(
      409,
      "IDEMPOTENCY_KEY_CONFLICT",
      "Idempotency-Key was already used with a different request payload or actor"
    );
  }

  if (existing.responseStatus === null || existing.responseStatus === undefined) {
    throw new InventoryHttpError(
      409,
      "IDEMPOTENCY_IN_PROGRESS",
      "Previous request with this Idempotency-Key did not complete"
    );
  }

  return {
    claimed: false,
    responseStatus: existing.responseStatus,
    responseBody: existing.responseBody,
  };
}

export async function finalizeIdempotencyInTx(
  tx: Prisma.TransactionClient,
  recordId: bigint,
  responseStatus: number,
  responseBody: unknown
): Promise<void> {
  await tx.idempotencyRecord.update({
    where: { id: recordId },
    data: {
      responseStatus,
      responseBody: responseBody as Prisma.InputJsonValue,
    },
  });
}
