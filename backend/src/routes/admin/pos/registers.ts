import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  cashEventSchema,
  closeSessionSchema,
  createRegisterSchema,
  openSessionSchema,
  posSessionListQuerySchema,
  registerAssignmentsSchema,
  updateRegisterSchema,
} from "../../../schemas/admin/pos/pos.schema.js";
import { parsePositiveIntId, isUniqueViolation, recordAudit } from "../../../utils/audit.js";
import {
  PosServiceError,
  closeRegisterSession,
  openRegisterSession,
  postCashDrawerEvent,
  serializeSession,
} from "../../../services/pos/posService.js";

function handlePosError(fastify: FastifyInstance, request: FastifyRequest, reply: FastifyReply, err: any) {
  if (err instanceof PosServiceError) {
    return reply.status(err.statusCode).send({ success: false, code: err.code, message: err.message });
  }
  if (err?.statusCode && err?.code) {
    return reply.status(err.statusCode).send({ success: false, code: err.code, message: err.message });
  }
  fastify.adminLogger.error(`POS route error: ${err?.message}`, { requestId: request.id });
  return reply.status(500).send({ success: false, message: "Server error processing POS request" });
}

function getIdempotencyKey(request: FastifyRequest): string | null {
  const raw = request.headers["idempotency-key"];
  const val = Array.isArray(raw) ? raw[0] : raw;
  return typeof val === "string" && val.trim().length >= 8 ? val.trim() : null;
}

async function posRegisterRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/registers/read",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("POS_REGISTER", "READ")],
      schema: { tags: ["POS"], summary: "List registers and active/recent sessions for authorized outlets" },
    },
    async (request, reply) => {
      const auth = request.auth!;
      const q = request.query as { storeId?: unknown; registerKind?: unknown };
      const storeIdParam = q.storeId;
      const storeId = storeIdParam !== undefined ? parsePositiveIntId(storeIdParam) ?? undefined : undefined;
      if (storeIdParam !== undefined && !storeId) {
        return reply.status(400).send({ success: false, message: "Invalid storeId" });
      }
      const registerKindParam =
        q.registerKind === "GROCERY" || q.registerKind === "CAFE" ? q.registerKind : undefined;
      if (q.registerKind !== undefined && !registerKindParam) {
        return reply.status(400).send({ success: false, message: "Invalid registerKind" });
      }
      if (storeId !== undefined && !auth.hasPermission("POS_REGISTER", "READ", storeId)) {
        return reply.status(403).send({ success: false, message: "Outlet access denied" });
      }

      const allowedStoreIds = auth.authorizedStoreIdsFor("POS_REGISTER", "READ").filter((id): id is number => id !== null);
      const targetStoreIds = storeId !== undefined ? [storeId] : allowedStoreIds;

      const [registers, openSessions, myAssignments] = await Promise.all([
        fastify.prisma.register.findMany({
          where: {
            organizationId: auth.organizationId,
            storeId: { in: targetStoreIds },
            ...(registerKindParam ? { registerKind: registerKindParam } : {}),
            isActive: true,
            archivedAt: null,
          },
          include: {
            store: { select: { id: true, code: true, name: true, city: true } },
            assignments: {
              where: { isActive: true, archivedAt: null },
              include: {
                admin: {
                  select: {
                    id: true,
                    name: true,
                    email: true,
                    employee: { select: { employeeCode: true, designation: true } },
                  },
                },
              },
              orderBy: [{ isPrimary: "desc" }, { assignedAt: "asc" }],
            },
          },
          orderBy: [{ storeId: "asc" }, { code: "asc" }],
        }),
        fastify.prisma.registerSession.findMany({
          where: {
            organizationId: auth.organizationId,
            storeId: { in: targetStoreIds },
            status: "OPEN",
            ...(registerKindParam ? { register: { registerKind: registerKindParam } } : {}),
          },
          include: {
            register: { select: { id: true, code: true, name: true } },
            openedBy: { select: { id: true, name: true } },
          },
          orderBy: { openedAt: "desc" },
        }),
        fastify.prisma.registerAssignment.findMany({
          where: {
            organizationId: auth.organizationId,
            storeId: { in: targetStoreIds },
            adminId: auth.adminId,
            isActive: true,
            archivedAt: null,
          },
          select: { registerId: true },
        }),
      ]);

      // Always return every active till at authorized outlets so the POS dropdown is usable.
      // Open/close still enforces assignment (or manager bypass / unassigned-till fallback).
      const assignedRegisterIds = new Set(myAssignments.map((a) => a.registerId));

      return reply.send({
        success: true,
        data: {
          registers: registers.map((r) => ({
            id: String(r.id),
            storeId: String(r.storeId),
            store: {
              id: String(r.store.id),
              code: r.store.code,
              name: r.store.name,
              city: r.store.city,
            },
            code: r.code,
            name: r.name,
            registerKind: r.registerKind,
            isActive: r.isActive,
            assignedToMe: assignedRegisterIds.has(r.id),
            assignments: r.assignments.map((a) => ({
              adminId: String(a.adminId),
              adminName: a.admin.name,
              adminEmail: a.admin.email,
              employeeCode: a.admin.employee?.employeeCode ?? null,
              designation: a.admin.employee?.designation ?? null,
              isPrimary: a.isPrimary,
            })),
          })),
          openSessions: openSessions.map(serializeSession),
        },
      });
    }
  );

  fastify.post(
    "/registers/create/:storeId",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("POS_REGISTER", "CREATE", (req) =>
          parsePositiveIntId((req.params as { storeId?: unknown }).storeId)
        ),
      ],
      schema: { tags: ["POS"], summary: "Create a POS register terminal at an outlet" },
    },
    async (request, reply) => {
      try {
        const storeId = parsePositiveIntId((request.params as { storeId?: unknown }).storeId)!;
        const parsed = createRegisterSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid register payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }
        const auth = request.auth!;
        const created = await fastify.prisma.$transaction(async (tx) => {
          const reg = await tx.register.create({
            data: {
              organizationId: auth.organizationId,
              storeId,
              code: parsed.data.code,
              name: parsed.data.name,
              registerKind: parsed.data.registerKind,
            },
            include: { store: { select: { id: true, code: true, name: true, city: true } } },
          });
          await recordAudit(tx, request, {
            storeId,
            resource: "POS_REGISTER",
            action: "CREATE",
            entityType: "Register",
            entityId: reg.id,
            summary: `Created POS register ${reg.code}`,
          });
          return reg;
        });
        return reply.status(201).send({
          success: true,
          message: "Register created",
          data: { id: String(created.id), storeId: String(created.storeId), code: created.code, name: created.name },
        });
      } catch (err: any) {
        if (isUniqueViolation(err)) {
          return reply.status(409).send({ success: false, message: "Register code already exists at this outlet" });
        }
        return handlePosError(fastify, request, reply, err);
      }
    }
  );

  fastify.patch(
    "/registers/update/:storeId/:registerId",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("POS_REGISTER", "CREATE", (req) =>
          parsePositiveIntId((req.params as { storeId?: unknown }).storeId)
        ),
      ],
      schema: { tags: ["POS"], summary: "Update a POS billing counter name or active flag" },
    },
    async (request, reply) => {
      try {
        const storeId = parsePositiveIntId((request.params as { storeId?: unknown }).storeId)!;
        const registerId = parsePositiveIntId((request.params as { registerId?: unknown }).registerId);
        if (!registerId) {
          return reply.status(400).send({ success: false, message: "Invalid registerId" });
        }
        const parsed = updateRegisterSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid register update payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }
        const auth = request.auth!;
        const existing = await fastify.prisma.register.findFirst({
          where: { id: registerId, storeId, organizationId: auth.organizationId },
        });
        if (!existing || existing.archivedAt) {
          return reply.status(404).send({ success: false, message: "Register not found" });
        }
        const updated = await fastify.prisma.$transaction(async (tx) => {
          const reg = await tx.register.update({
            where: { id: existing.id },
            data: {
              ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
              ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
            },
          });
          await recordAudit(tx, request, {
            storeId,
            resource: "POS_REGISTER",
            action: "UPDATE",
            entityType: "Register",
            entityId: reg.id,
            summary: `Updated POS register ${reg.code}`,
          });
          return reg;
        });
        return reply.send({
          success: true,
          message: "Register updated",
          data: {
            id: String(updated.id),
            storeId: String(updated.storeId),
            code: updated.code,
            name: updated.name,
            isActive: updated.isActive,
          },
        });
      } catch (err: any) {
        return handlePosError(fastify, request, reply, err);
      }
    }
  );

  fastify.post(
    "/registers/archive/:storeId/:registerId",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("POS_REGISTER", "CREATE", (req) =>
          parsePositiveIntId((req.params as { storeId?: unknown }).storeId)
        ),
      ],
      schema: { tags: ["POS"], summary: "Archive (retire) a POS billing counter" },
    },
    async (request, reply) => {
      try {
        const storeId = parsePositiveIntId((request.params as { storeId?: unknown }).storeId)!;
        const registerId = parsePositiveIntId((request.params as { registerId?: unknown }).registerId);
        if (!registerId) {
          return reply.status(400).send({ success: false, message: "Invalid registerId" });
        }
        const auth = request.auth!;
        const existing = await fastify.prisma.register.findFirst({
          where: { id: registerId, storeId, organizationId: auth.organizationId, archivedAt: null },
        });
        if (!existing) {
          return reply.status(404).send({ success: false, message: "Register not found" });
        }
        const openSession = await fastify.prisma.registerSession.findFirst({
          where: { registerId, storeId, status: "OPEN" },
        });
        if (openSession) {
          return reply.status(409).send({
            success: false,
            message: "Close the open till session before archiving this counter",
          });
        }
        await fastify.prisma.$transaction(async (tx) => {
          await tx.register.update({
            where: { id: existing.id },
            data: { isActive: false, archivedAt: new Date() },
          });
          await tx.registerAssignment.updateMany({
            where: { registerId: existing.id, isActive: true },
            data: { isActive: false, archivedAt: new Date() },
          });
          await recordAudit(tx, request, {
            storeId,
            resource: "POS_REGISTER",
            action: "ARCHIVE",
            entityType: "Register",
            entityId: existing.id,
            summary: `Archived POS register ${existing.code}`,
          });
        });
        return reply.send({
          success: true,
          message: "Register archived",
          data: { id: String(existing.id), archived: true },
        });
      } catch (err: any) {
        return handlePosError(fastify, request, reply, err);
      }
    }
  );

  fastify.put(
    "/registers/assignments/:storeId/:registerId",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("POS_REGISTER", "CREATE", (req) =>
          parsePositiveIntId((req.params as { storeId?: unknown }).storeId)
        ),
      ],
      schema: {
        tags: ["POS"],
        summary: "Replace cashier assignments for a billing counter",
      },
    },
    async (request, reply) => {
      try {
        const storeId = parsePositiveIntId((request.params as { storeId?: unknown }).storeId)!;
        const registerId = parsePositiveIntId((request.params as { registerId?: unknown }).registerId);
        if (!registerId) {
          return reply.status(400).send({ success: false, message: "Invalid registerId" });
        }
        const parsed = registerAssignmentsSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid assignments payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }
        const auth = request.auth!;
        const register = await fastify.prisma.register.findFirst({
          where: {
            id: registerId,
            storeId,
            organizationId: auth.organizationId,
            archivedAt: null,
          },
        });
        if (!register) {
          return reply.status(404).send({ success: false, message: "Register not found" });
        }

        const adminIds = [...new Set(parsed.data.assignments.map((a) => a.adminId))];
        if (adminIds.length > 0) {
          const admins = await fastify.prisma.admin.findMany({
            where: {
              organizationId: auth.organizationId,
              id: { in: adminIds },
              isActive: true,
              isDeleted: false,
            },
            select: {
              id: true,
              orgRoleAssignments: {
                where: { isActive: true },
                select: { id: true },
                take: 1,
              },
              storeRoleAssignments: {
                where: { storeId, isActive: true },
                select: { id: true },
                take: 1,
              },
              employee: {
                select: {
                  storePlacements: {
                    where: { storeId, isActive: true },
                    select: { id: true },
                    take: 1,
                  },
                },
              },
            },
          });
          if (admins.length !== adminIds.length) {
            return reply.status(400).send({
              success: false,
              message: "One or more cashiers are invalid or inactive",
            });
          }
          const notAtStore = admins.filter(
            (a) =>
              a.orgRoleAssignments.length === 0 &&
              a.storeRoleAssignments.length === 0 &&
              (a.employee?.storePlacements.length ?? 0) === 0
          );
          if (notAtStore.length > 0) {
            return reply.status(400).send({
              success: false,
              message:
                "Assigned cashiers must have outlet placement or a role at this store (or an org-wide role)",
            });
          }
        }

        const primaryCount = parsed.data.assignments.filter((a) => a.isPrimary).length;
        if (primaryCount > 1) {
          return reply.status(400).send({
            success: false,
            message: "Only one primary cashier can be assigned per counter",
          });
        }

        await fastify.prisma.$transaction(async (tx) => {
          await tx.registerAssignment.updateMany({
            where: { registerId, isActive: true },
            data: { isActive: false, archivedAt: new Date() },
          });
          for (const row of parsed.data.assignments) {
            await tx.registerAssignment.upsert({
              where: { registerId_adminId: { registerId, adminId: row.adminId } },
              create: {
                organizationId: auth.organizationId,
                storeId,
                registerId,
                adminId: row.adminId,
                isPrimary: row.isPrimary,
                isActive: true,
              },
              update: {
                isPrimary: row.isPrimary,
                isActive: true,
                archivedAt: null,
                assignedAt: new Date(),
              },
            });
          }
          await recordAudit(tx, request, {
            storeId,
            resource: "POS_REGISTER",
            action: "UPDATE",
            entityType: "RegisterAssignment",
            entityId: registerId,
            summary: `Updated cashier assignments for ${register.code} (${parsed.data.assignments.length})`,
          });
        });

        return reply.send({
          success: true,
          message: "Counter assignments updated",
          data: {
            registerId: String(registerId),
            assignmentCount: parsed.data.assignments.length,
          },
        });
      } catch (err: any) {
        return handlePosError(fastify, request, reply, err);
      }
    }
  );

  fastify.post(
    "/sessions/open/:storeId",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("POS_REGISTER", "UPDATE", (req) =>
          parsePositiveIntId((req.params as { storeId?: unknown }).storeId)
        ),
      ],
      schema: { tags: ["POS"], summary: "Open a POS till session" },
    },
    async (request, reply) => {
      try {
        const storeId = parsePositiveIntId((request.params as { storeId?: unknown }).storeId)!;
        const idempotencyKey = getIdempotencyKey(request);
        if (!idempotencyKey) {
          return reply.status(400).send({ success: false, message: "Idempotency-Key header is required" });
        }
        const parsed = openSessionSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid open session payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }
        const result = await openRegisterSession(fastify.prisma, request, {
          storeId,
          registerId: parsed.data.registerId,
          openingFloat: parsed.data.openingFloat,
          idempotencyKey,
        });
        return reply.status(result.statusCode).send(result.body);
      } catch (err: any) {
        return handlePosError(fastify, request, reply, err);
      }
    }
  );

  fastify.post(
    "/sessions/close/:storeId/:sessionId",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("POS_REGISTER", "UPDATE", (req) =>
          parsePositiveIntId((req.params as { storeId?: unknown }).storeId)
        ),
      ],
      schema: { tags: ["POS"], summary: "Close a POS till session with cash variance calculation" },
    },
    async (request, reply) => {
      try {
        const storeId = parsePositiveIntId((request.params as { storeId?: unknown }).storeId)!;
        const sessionId = parsePositiveIntId((request.params as { sessionId?: unknown }).sessionId);
        if (!sessionId) {
          return reply.status(400).send({ success: false, message: "Invalid sessionId" });
        }
        const idempotencyKey = getIdempotencyKey(request);
        if (!idempotencyKey) {
          return reply.status(400).send({ success: false, message: "Idempotency-Key header is required" });
        }
        const parsed = closeSessionSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid close session payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }
        const result = await closeRegisterSession(fastify.prisma, request, {
          storeId,
          sessionId,
          actualClosingCash: parsed.data.actualClosingCash,
          closeNotes: parsed.data.closeNotes,
          forceClose: parsed.data.forceClose,
          idempotencyKey,
        });
        return reply.status(result.statusCode).send(result.body);
      } catch (err: any) {
        return handlePosError(fastify, request, reply, err);
      }
    }
  );

  fastify.post(
    "/sessions/cash-event/:storeId/:sessionId",
    {
      preHandler: [
        fastify.verifySession,
        fastify.authorizeAction("POS_REGISTER", "UPDATE", (req) =>
          parsePositiveIntId((req.params as { storeId?: unknown }).storeId)
        ),
      ],
      schema: { tags: ["POS"], summary: "Record PAID_IN, PAID_OUT, or SAFE_DROP cash drawer event" },
    },
    async (request, reply) => {
      try {
        const storeId = parsePositiveIntId((request.params as { storeId?: unknown }).storeId)!;
        const sessionId = parsePositiveIntId((request.params as { sessionId?: unknown }).sessionId);
        if (!sessionId) {
          return reply.status(400).send({ success: false, message: "Invalid sessionId" });
        }
        const idempotencyKey = getIdempotencyKey(request);
        if (!idempotencyKey) {
          return reply.status(400).send({ success: false, message: "Idempotency-Key header is required" });
        }
        const parsed = cashEventSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid cash event payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }
        const result = await postCashDrawerEvent(fastify.prisma, request, {
          storeId,
          sessionId,
          eventType: parsed.data.eventType,
          amount: parsed.data.amount,
          reason: parsed.data.reason,
          idempotencyKey,
        });
        return reply.status(result.statusCode).send(result.body);
      } catch (err: any) {
        return handlePosError(fastify, request, reply, err);
      }
    }
  );

  fastify.get(
    "/sessions/read",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("POS_REGISTER", "READ")],
      schema: { tags: ["POS"], summary: "List register shift sessions (open & closed) for authorized outlets" },
    },
    async (request, reply) => {
      const auth = request.auth!;
      const parsed = posSessionListQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.status(400).send({
          success: false,
          message: "Invalid query parameters",
          errors: parsed.error.flatten().fieldErrors,
        });
      }

      const { storeId, registerId, registerKind, status, search, page, limit } = parsed.data;
      if (storeId !== undefined && !auth.hasPermission("POS_REGISTER", "READ", storeId)) {
        return reply.status(403).send({ success: false, message: "Outlet access denied" });
      }

      const allowedStoreIds = auth
        .authorizedStoreIdsFor("POS_REGISTER", "READ")
        .filter((id): id is number => id !== null);
      const targetStoreIds = storeId !== undefined ? [storeId] : allowedStoreIds;

      if (targetStoreIds.length === 0) {
        return reply.send({
          success: true,
          message: "Register sessions fetched",
          data: [],
          pagination: { page, limit, total: 0, totalPages: 1 },
        });
      }

      const where: any = {
        organizationId: auth.organizationId,
        storeId: { in: targetStoreIds },
        ...(registerId !== undefined ? { registerId } : {}),
        ...(registerKind ? { register: { registerKind } } : {}),
        ...(status !== "ALL" ? { status } : {}),
        ...(search
          ? {
              OR: [
                { register: { code: { contains: search, mode: "insensitive" } } },
                { register: { name: { contains: search, mode: "insensitive" } } },
                { openedBy: { name: { contains: search, mode: "insensitive" } } },
                { closedBy: { name: { contains: search, mode: "insensitive" } } },
              ],
            }
          : {}),
      };

      const skip = (page - 1) * limit;
      const [total, rows] = await Promise.all([
        fastify.prisma.registerSession.count({ where }),
        fastify.prisma.registerSession.findMany({
          where,
          include: {
            store: { select: { id: true, code: true, name: true } },
            register: { select: { id: true, code: true, name: true } },
            openedBy: { select: { id: true, name: true } },
            closedBy: { select: { id: true, name: true } },
          },
          orderBy: [{ openedAt: "desc" }],
          skip,
          take: limit,
        }),
      ]);

      return reply.send({
        success: true,
        message: "Register sessions fetched",
        data: rows.map(serializeSession),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      });
    }
  );
}

export default posRegisterRoutes;
