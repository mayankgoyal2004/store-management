import { FastifyRequest } from "fastify";
import { Prisma } from "../../generated/prisma/client.js";

export function parsePositiveIntId(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    const n = Number(raw.trim());
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  return null;
}

export function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: string }).code === "P2002"
  );
}

export function actorRoleSnapshot(request: FastifyRequest, storeId?: number | null): string {
  const auth = request.auth;
  if (!auth) return "SYSTEM";
  if (auth.orgRoles.length > 0) {
    return auth.orgRoles.map((r) => r.roleType).join(",");
  }
  if (storeId != null) {
    const st = auth.accessibleStores.find((s) => s.id === storeId);
    if (st && st.roles.length > 0) {
      return st.roles.map((r) => r.roleType).join(",");
    }
  }
  const allRoles = new Set<string>();
  auth.accessibleStores.forEach((s) => s.roles.forEach((r) => allRoles.add(r.roleType)));
  return [...allRoles].join(",") || "STAFF";
}

export async function recordAudit(
  tx: Prisma.TransactionClient,
  request: FastifyRequest,
  params: {
    storeId?: number | null;
    resource: string;
    action: string;
    entityType: string;
    entityId: string | number;
    summary: string;
    changes?: Prisma.InputJsonValue;
  }
) {
  const auth = request.auth!;
  await tx.auditLog.create({
    data: {
      organizationId: auth.organizationId,
      storeId: params.storeId ?? null,
      actorAdminId: auth.adminId,
      actorRole: actorRoleSnapshot(request, params.storeId),
      resource: params.resource,
      action: params.action,
      entityType: params.entityType,
      entityId: String(params.entityId),
      requestId: request.id,
      ipAddress: request.ip,
      summary: params.summary,
      changes: params.changes,
    },
  });
}
