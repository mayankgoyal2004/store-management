import { FastifyInstance } from "fastify";
import {
  roleIdParamSchema,
  updateRolePermissionsSchema,
} from "../../../schemas/admin/staff/staff.schema.js";
import { recordAudit } from "../../../utils/audit.js";

export async function staffPermissionsReadRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/read",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("PERMISSION", "READ")],
      schema: {
        tags: ["Staff", "RBAC"],
        summary: "List all permissions in the RBAC catalog",
      },
    },
    async (request, reply) => {
      try {
        const permissions = await fastify.prisma.permission.findMany({
          orderBy: [{ resource: "asc" }, { action: "asc" }],
        });

        return reply.send({
          success: true,
          data: permissions.map((p) => ({
            id: String(p.id),
            resource: p.resource,
            action: p.action,
            name: p.name,
            key: `${p.resource}:${p.action}`,
            description: p.description,
          })),
        });
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/staff/permissions/read failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while loading permission catalog.",
        });
      }
    }
  );
}

export async function staffRolesUpdateRoutes(fastify: FastifyInstance) {
  fastify.put(
    "/update/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("ROLE", "UPDATE")],
      schema: {
        tags: ["Staff", "RBAC"],
        summary: "Update granted permissions for a role (Super Admin is locked)",
      },
    },
    async (request, reply) => {
      const parsedParam = roleIdParamSchema.safeParse(request.params);
      if (!parsedParam.success) {
        return reply.status(400).send({
          success: false,
          message: "Invalid role id",
        });
      }

      const parsedBody = updateRolePermissionsSchema.safeParse(request.body);
      if (!parsedBody.success) {
        return reply.status(400).send({
          success: false,
          message: "Invalid permission list",
          errors: parsedBody.error.flatten().fieldErrors,
        });
      }

      try {
        const roleId = parsedParam.data.id;
        const role = await fastify.prisma.role.findUnique({
          where: { id: roleId },
          include: {
            permissions: {
              where: { effect: "ALLOW" },
              include: { permission: true },
            },
          },
        });

        if (!role || !role.isActive || role.isDeleted) {
          return reply.status(404).send({
            success: false,
            message: "Role not found",
          });
        }

        if (role.roleType === "SUPER_ADMIN") {
          return reply.status(403).send({
            success: false,
            message: "Super Admin role always has all permissions and cannot be modified.",
          });
        }

        const requestedKeys = new Set(parsedBody.data.permissionKeys);
        const allPermissions = await fastify.prisma.permission.findMany();
        const matchedPermissions = allPermissions.filter(
          (p) => requestedKeys.has(`${p.resource}:${p.action}`) || requestedKeys.has(p.name)
        );

        const defaultScope = role.scope === "ORGANIZATION" ? "ALL" : "ASSIGNED";
        const previousKeys = role.permissions
          .map((rp) => `${rp.permission.resource}:${rp.permission.action}`)
          .sort();
        const nextKeys = matchedPermissions
          .map((p) => `${p.resource}:${p.action}`)
          .sort();

        const updatedRole = await fastify.prisma.$transaction(async (tx) => {
          await tx.rolePermission.deleteMany({
            where: { roleId },
          });

          if (matchedPermissions.length > 0) {
            await tx.rolePermission.createMany({
              data: matchedPermissions.map((p) => ({
                roleId,
                permissionId: p.id,
                scope: defaultScope,
                effect: "ALLOW",
              })),
            });
          }

          await recordAudit(tx, request, {
            resource: "ROLE",
            action: "UPDATE",
            entityType: "Role",
            entityId: roleId,
            summary: `Updated permissions for ${role.name} (${nextKeys.length} enabled)`,
            changes: {
              roleName: role.name,
              roleType: role.roleType,
              previousCount: previousKeys.length,
              nextCount: nextKeys.length,
            },
          });

          return tx.role.findUniqueOrThrow({
            where: { id: roleId },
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
          });
        });

        return reply.send({
          success: true,
          message: `Permissions updated for ${updatedRole.name}`,
          data: {
            id: String(updatedRole.id),
            name: updatedRole.name,
            roleType: updatedRole.roleType,
            scope: updatedRole.scope,
            priority: updatedRole.priority,
            isSystem: updatedRole.isSystem,
            isLocked: false,
            permissions: updatedRole.permissions.map((rp) => ({
              id: String(rp.permission.id),
              name: rp.permission.name,
              key: `${rp.permission.resource}:${rp.permission.action}`,
              description: rp.permission.description,
            })),
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`PUT /admin/staff/roles/update/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while updating role permissions.",
        });
      }
    }
  );
}
