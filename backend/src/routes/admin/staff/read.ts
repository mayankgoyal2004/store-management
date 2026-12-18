import { FastifyInstance } from "fastify";
import { Prisma } from "../../../../generated/prisma/client.js";
import {
  shiftListQuerySchema,
  staffListQuerySchema,
} from "../../../schemas/admin/staff/staff.schema.js";
import { parsePositiveIntId } from "../../../utils/audit.js";

export function serializeEmployee(emp: any) {
  return {
    id: String(emp.id),
    organizationId: String(emp.organizationId),
    employeeCode: emp.employeeCode,
    name: emp.name,
    email: emp.email,
    phone: emp.phone,
    designation: emp.designation,
    primaryStoreId: emp.primaryStoreId ? String(emp.primaryStoreId) : null,
    isActive: emp.isActive,
    joinedAt: emp.joinedAt.toISOString(),
    archivedAt: emp.archivedAt ? emp.archivedAt.toISOString() : null,
    hasLoginAccount: Boolean(emp.adminId),
    account: emp.admin
      ? {
          id: String(emp.admin.id),
          email: emp.admin.email,
          isActive: emp.admin.isActive,
          lastLoginAt: emp.admin.lastLoginAt ? emp.admin.lastLoginAt.toISOString() : null,
          orgRoles: (emp.admin.orgRoleAssignments ?? [])
            .filter((g: any) => g.isActive)
            .map((g: any) => ({
              roleId: String(g.role.id),
              roleType: g.role.roleType,
              roleName: g.role.name,
            })),
          storeRoles: (emp.admin.storeRoleAssignments ?? [])
            .filter((g: any) => g.isActive)
            .map((g: any) => ({
              storeId: String(g.storeId),
              storeCode: g.store?.code,
              roleId: String(g.role.id),
              roleType: g.role.roleType,
              roleName: g.role.name,
              isPrimary: g.isPrimary,
            })),
        }
      : null,
    storePlacements: (emp.storePlacements ?? [])
      .filter((p: any) => p.isActive)
      .map((p: any) => ({
        storeId: String(p.storeId),
        storeCode: p.store?.code,
        storeName: p.store?.name,
      })),
  };
}

const employeeInclude = {
  storePlacements: {
    where: { isActive: true },
    include: { store: { select: { id: true, code: true, name: true } } },
  },
  admin: {
    select: {
      id: true,
      email: true,
      isActive: true,
      lastLoginAt: true,
      orgRoleAssignments: {
        where: { isActive: true },
        include: { role: { select: { id: true, roleType: true, name: true } } },
      },
      storeRoleAssignments: {
        where: { isActive: true },
        include: {
          store: { select: { id: true, code: true } },
          role: { select: { id: true, roleType: true, name: true } },
        },
      },
    },
  },
} satisfies Prisma.EmployeeInclude;

async function staffReadRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("EMPLOYEE", "READ")],
      schema: {
        tags: ["Staff"],
        summary: "List staff profiles scoped by caller outlet permissions",
      },
    },
    async (request, reply) => {
      try {
        const parsed = staffListQuerySchema.safeParse(request.query);
        if (!parsed.success) {
          return reply.status(400).send({ success: false, message: "Invalid query parameters" });
        }

        const auth = request.auth!;
        const { storeId, isActive, hasLogin, search, page, limit } = parsed.data;
        const hasOrgRead = auth.orgPermissions.has("EMPLOYEE:READ");
        const allowedStoreIds = auth.authorizedStoreIdsFor("EMPLOYEE", "READ");

        if (storeId && !hasOrgRead && !allowedStoreIds.includes(storeId)) {
          return reply.status(403).send({
            success: false,
            message: "Access denied for the requested outlet",
          });
        }

        const scopedStoreFilter: Prisma.EmployeeWhereInput = storeId
          ? {
              OR: [
                { primaryStoreId: storeId },
                { storePlacements: { some: { storeId, isActive: true } } },
              ],
            }
          : hasOrgRead
          ? {}
          : {
              OR: [
                { primaryStoreId: { in: allowedStoreIds } },
                { storePlacements: { some: { storeId: { in: allowedStoreIds }, isActive: true } } },
              ],
            };

        const andFilters: Prisma.EmployeeWhereInput[] = [
          { organizationId: auth.organizationId },
          scopedStoreFilter,
        ];

        if (isActive !== undefined) {
          andFilters.push({ isActive: isActive === "true" });
        }
        if (hasLogin === "true") {
          andFilters.push({ adminId: { not: null } });
        } else if (hasLogin === "false") {
          andFilters.push({ adminId: null });
        }
        if (search) {
          andFilters.push({
            OR: [
              { name: { contains: search, mode: "insensitive" } },
              { employeeCode: { contains: search, mode: "insensitive" } },
              { phone: { contains: search, mode: "insensitive" } },
              { email: { contains: search, mode: "insensitive" } },
            ],
          });
        }

        const where: Prisma.EmployeeWhereInput = { AND: andFilters };

        const [total, employees] = await Promise.all([
          fastify.prisma.employee.count({ where }),
          fastify.prisma.employee.findMany({
            where,
            include: employeeInclude,
            orderBy: [{ isActive: "desc" }, { id: "asc" }],
            skip: (page - 1) * limit,
            take: limit,
          }),
        ]);

        return reply.send({
          success: true,
          data: employees.map(serializeEmployee),
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/staff/read failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while loading staff." });
      }
    }
  );

  fastify.get(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("EMPLOYEE", "READ")],
      schema: {
        tags: ["Staff"],
        summary: "Get single staff member profile if within caller outlet scope",
      },
    },
    async (request, reply) => {
      try {
        const empId = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!empId) {
          return reply.status(400).send({ success: false, message: "Invalid staff ID" });
        }

        const auth = request.auth!;
        const employee = await fastify.prisma.employee.findFirst({
          where: { id: empId, organizationId: auth.organizationId },
          include: employeeInclude,
        });

        if (!employee) {
          return reply.status(404).send({ success: false, message: "Staff member not found" });
        }

        if (!auth.orgPermissions.has("EMPLOYEE:READ")) {
          const allowedIds = new Set(auth.authorizedStoreIdsFor("EMPLOYEE", "READ"));
          const hasPlacement =
            (employee.primaryStoreId && allowedIds.has(employee.primaryStoreId)) ||
            employee.storePlacements.some((p) => p.isActive && allowedIds.has(p.storeId));
          if (!hasPlacement) {
            return reply.status(403).send({
              success: false,
              message: "Access denied for staff outside your outlets",
            });
          }
        }

        return reply.send({ success: true, data: serializeEmployee(employee) });
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/staff/read/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while loading staff." });
      }
    }
  );
}

export async function staffShiftsReadRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/read",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("SHIFT", "READ")],
      schema: {
        tags: ["Staff", "Shifts"],
        summary: "List staff shifts scoped to authorized outlets",
      },
    },
    async (request, reply) => {
      try {
        const parsed = shiftListQuerySchema.safeParse(request.query);
        if (!parsed.success) {
          return reply.status(400).send({ success: false, message: "Invalid query parameters" });
        }

        const auth = request.auth!;
        const { storeId, employeeId, businessDate, page, limit } = parsed.data;
        const hasOrgRead = auth.orgPermissions.has("SHIFT:READ");
        const allowedStoreIds = auth.authorizedStoreIdsFor("SHIFT", "READ");

        if (storeId && !hasOrgRead && !allowedStoreIds.includes(storeId)) {
          return reply.status(403).send({
            success: false,
            message: "Access denied for the requested outlet",
          });
        }

        const where: Prisma.StaffShiftWhereInput = {
          organizationId: auth.organizationId,
          ...(storeId ? { storeId } : hasOrgRead ? {} : { storeId: { in: allowedStoreIds } }),
          ...(employeeId ? { employeeId } : {}),
          ...(businessDate ? { businessDate: new Date(`${businessDate}T00:00:00.000Z`) } : {}),
        };

        const [total, shifts] = await Promise.all([
          fastify.prisma.staffShift.count({ where }),
          fastify.prisma.staffShift.findMany({
            where,
            include: {
              store: { select: { id: true, code: true, name: true } },
              employee: { select: { id: true, employeeCode: true, name: true } },
              shiftTemplate: { select: { id: true, name: true, crossesMidnight: true } },
            },
            orderBy: [{ businessDate: "desc" }, { startsAt: "asc" }],
            skip: (page - 1) * limit,
            take: limit,
          }),
        ]);

        return reply.send({
          success: true,
          data: shifts.map((s) => ({
            id: String(s.id),
            storeId: String(s.storeId),
            storeCode: s.store.code,
            storeName: s.store.name,
            employeeId: String(s.employeeId),
            employeeCode: s.employee.employeeCode,
            employeeName: s.employee.name,
            shiftTemplateId: s.shiftTemplateId ? String(s.shiftTemplateId) : null,
            shiftTemplateName: s.shiftTemplate?.name ?? null,
            businessDate: s.businessDate.toISOString().slice(0, 10),
            startsAt: s.startsAt.toISOString(),
            endsAt: s.endsAt.toISOString(),
            status: s.status,
            notes: s.notes,
          })),
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/staff/shifts/read failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while loading shifts." });
      }
    }
  );
}

export async function staffRolesReadRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/read",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("ROLE", "READ")],
      schema: {
        tags: ["Staff", "RBAC"],
        summary: "List active role templates and permission mappings",
      },
    },
    async (request, reply) => {
      try {
        const roles = await fastify.prisma.role.findMany({
          where: { isActive: true, isDeleted: false, scope: { not: null } },
          include: {
            permissions: {
              where: { effect: "ALLOW" },
              include: {
                permission: {
                  select: { id: true, name: true, resource: true, action: true, description: true },
                },
              },
            },
          },
          orderBy: { priority: "desc" },
        });

        return reply.send({
          success: true,
          data: roles.map((r) => ({
            id: String(r.id),
            name: r.name,
            roleType: r.roleType,
            scope: r.scope,
            priority: r.priority,
            isSystem: r.isSystem,
            isLocked: r.roleType === "SUPER_ADMIN",
            permissions: r.permissions.map((rp) => ({
              id: String(rp.permission.id),
              name: rp.permission.name,
              key: `${rp.permission.resource}:${rp.permission.action}`,
              description: rp.permission.description,
            })),
          })),
        });
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/staff/roles/read failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while loading roles." });
      }
    }
  );
}

export async function staffShiftTemplatesReadRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/read",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("SHIFT", "READ")],
      schema: {
        tags: ["Staff", "Shifts"],
        summary: "List active shift templates for the organization",
      },
    },
    async (request, reply) => {
      try {
        const templates = await fastify.prisma.shiftTemplate.findMany({
          where: { organizationId: request.auth!.organizationId, isActive: true },
          orderBy: { id: "asc" },
        });
        return reply.send({
          success: true,
          data: templates.map((t) => ({
            id: String(t.id),
            name: t.name,
            startTime: t.startTime,
            endTime: t.endTime,
            crossesMidnight: t.crossesMidnight,
          })),
        });
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/staff/shift-templates/read failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while loading shift templates.",
        });
      }
    }
  );
}

export default staffReadRoutes;
