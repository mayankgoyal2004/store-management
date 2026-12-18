import type { FastifyInstance } from "fastify";
import type { Prisma } from "../../../../generated/prisma/client.js";
import { auditLogListQuerySchema } from "../../../schemas/admin/auditLogs/auditLogs.schema.js";

function parsePositiveBigIntId(raw: unknown): bigint | null {
  if (typeof raw === "bigint") {
    return raw > 0n ? raw : null;
  }
  if (typeof raw === "number") {
    return Number.isInteger(raw) && raw > 0 ? BigInt(raw) : null;
  }
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    const val = BigInt(raw.trim());
    return val > 0n ? val : null;
  }
  return null;
}

export function serializeAuditLog(log: any) {
  return {
    id: String(log.id),
    organizationId: String(log.organizationId),
    storeId: log.storeId !== null && log.storeId !== undefined ? String(log.storeId) : null,
    store: log.store ? { id: String(log.store.id), code: log.store.code, name: log.store.name } : null,
    actorAdminId:
      log.actorAdminId !== null && log.actorAdminId !== undefined ? String(log.actorAdminId) : null,
    actor: log.actorAdmin
      ? { id: String(log.actorAdmin.id), name: log.actorAdmin.name, email: log.actorAdmin.email }
      : null,
    actorRole: log.actorRole,
    resource: log.resource,
    action: log.action,
    entityType: log.entityType,
    entityId: log.entityId,
    requestId: log.requestId,
    ipAddress: log.ipAddress,
    summary: log.summary,
    changes: log.changes ?? null,
    createdAt: log.createdAt instanceof Date ? log.createdAt.toISOString() : String(log.createdAt),
  };
}

const auditLogInclude = {
  store: { select: { id: true, code: true, name: true } },
  actorAdmin: { select: { id: true, name: true, email: true } },
} satisfies Prisma.AuditLogInclude;

async function auditLogReadRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("AUDIT_LOG", "READ")],
      schema: {
        tags: ["Administration"],
        summary: "List immutable audit log entries scoped by caller permissions",
      },
    },
    async (request, reply) => {
      const parsed = auditLogListQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.status(400).send({ success: false, message: "Invalid query parameters" });
      }

      const auth = request.auth!;
      const { search, resource, action, storeId, startDate, endDate, page, limit } = parsed.data;
      const hasOrgRead = auth.orgPermissions.has("AUDIT_LOG:READ");
      const allowedStoreIds = auth.authorizedStoreIdsFor("AUDIT_LOG", "READ");

      if (storeId !== undefined && !hasOrgRead && !allowedStoreIds.includes(storeId)) {
        return reply.status(403).send({ success: false, message: "Outlet access denied" });
      }

      const andFilters: Prisma.AuditLogWhereInput[] = [];
      if (storeId !== undefined) {
        andFilters.push({ storeId });
      } else if (!hasOrgRead) {
        andFilters.push({ storeId: { in: allowedStoreIds } });
      }

      if (startDate || endDate) {
        andFilters.push({
          createdAt: {
            ...(startDate ? { gte: new Date(`${startDate}T00:00:00.000Z`) } : {}),
            ...(endDate ? { lte: new Date(`${endDate}T23:59:59.999Z`) } : {}),
          },
        });
      }

      if (search) {
        andFilters.push({
          OR: [
            { summary: { contains: search, mode: "insensitive" } },
            { entityType: { contains: search, mode: "insensitive" } },
            { entityId: { contains: search, mode: "insensitive" } },
            { resource: { contains: search, mode: "insensitive" } },
            { action: { contains: search, mode: "insensitive" } },
            { actorAdmin: { name: { contains: search, mode: "insensitive" } } },
          ],
        });
      }

      const where: Prisma.AuditLogWhereInput = {
        organizationId: auth.organizationId,
        ...(resource ? { resource: resource.toUpperCase() } : {}),
        ...(action ? { action: action.toUpperCase() } : {}),
        ...(andFilters.length > 0 ? { AND: andFilters } : {}),
      };

      const [total, items] = await Promise.all([
        fastify.prisma.auditLog.count({ where }),
        fastify.prisma.auditLog.findMany({
          where,
          include: auditLogInclude,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * limit,
          take: limit,
        }),
      ]);

      return reply.send({
        success: true,
        data: items.map(serializeAuditLog),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    }
  );

  fastify.get(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("AUDIT_LOG", "READ")],
      schema: {
        tags: ["Administration"],
        summary: "Get single audit log entry detail",
      },
    },
    async (request, reply) => {
      const id = parsePositiveBigIntId((request.params as { id?: unknown }).id);
      if (!id) return reply.status(400).send({ success: false, message: "Invalid audit log ID" });

      const auth = request.auth!;
      const log = await fastify.prisma.auditLog.findFirst({
        where: { id, organizationId: auth.organizationId },
        include: auditLogInclude,
      });
      if (!log) return reply.status(404).send({ success: false, message: "Audit log not found" });

      const hasOrgRead = auth.orgPermissions.has("AUDIT_LOG:READ");
      if (!hasOrgRead) {
        const allowed = new Set(auth.authorizedStoreIdsFor("AUDIT_LOG", "READ"));
        if (log.storeId === null || !allowed.has(log.storeId)) {
          return reply.status(403).send({ success: false, message: "Outlet access denied" });
        }
      }

      return reply.send({ success: true, data: serializeAuditLog(log) });
    }
  );
}

export default auditLogReadRoutes;
