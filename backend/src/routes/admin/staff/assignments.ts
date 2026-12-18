import { FastifyInstance } from "fastify";
import {
  staffPlacementsSchema,
  staffRoleAssignmentsSchema,
} from "../../../schemas/admin/staff/staff.schema.js";
import { parsePositiveIntId, recordAudit } from "../../../utils/audit.js";

export async function staffPlacementsRoutes(fastify: FastifyInstance) {
  // HR outlet placements (works with or without a login account)
  fastify.put(
    "/update/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("EMPLOYEE", "UPDATE")],
      schema: {
        tags: ["Staff"],
        summary: "Update employee outlet placements (independent of RBAC login grants)",
      },
    },
    async (request, reply) => {
      try {
        const empId = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!empId) {
          return reply.status(400).send({ success: false, message: "Invalid staff ID" });
        }

        const bodyParsed = staffPlacementsSchema.safeParse(request.body);
        if (!bodyParsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid placements payload",
            errors: bodyParsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const employee = await fastify.prisma.employee.findFirst({
          where: { id: empId, organizationId: auth.organizationId },
        });
        if (!employee) {
          return reply.status(404).send({ success: false, message: "Staff member not found" });
        }

        const requestedStoreIds = [
          ...new Set([
            ...bodyParsed.data.storeIds,
            ...(bodyParsed.data.primaryStoreId ? [bodyParsed.data.primaryStoreId] : []),
          ]),
        ];

        for (const sid of requestedStoreIds) {
          if (!auth.hasPermission("EMPLOYEE", "UPDATE", sid)) {
            return reply.status(403).send({
              success: false,
              message: `Not authorized to place staff at outlet ${sid}`,
            });
          }
        }

        if (requestedStoreIds.length > 0) {
          const validCount = await fastify.prisma.store.count({
            where: {
              id: { in: requestedStoreIds },
              organizationId: auth.organizationId,
              isActive: true,
              archivedAt: null,
            },
          });
          if (validCount !== requestedStoreIds.length) {
            return reply.status(400).send({
              success: false,
              message: "One or more outlets are archived or do not belong to this organization",
            });
          }
        }

        await fastify.prisma.$transaction(async (tx) => {
          await tx.employee.update({
            where: { id: employee.id },
            data: { primaryStoreId: bodyParsed.data.primaryStoreId ?? null },
          });

          const existing = await tx.employeeStoreAssignment.findMany({
            where: { organizationId: auth.organizationId, employeeId: employee.id },
          });

          for (const row of existing) {
            if (!requestedStoreIds.includes(row.storeId) && row.isActive) {
              if (!auth.hasPermission("EMPLOYEE", "UPDATE", row.storeId)) {
                throw new Error(`FORBIDDEN_STORE:${row.storeId}`);
              }
              await tx.employeeStoreAssignment.update({
                where: { id: row.id },
                data: { isActive: false },
              });
              if (employee.adminId) {
                await tx.storeRoleAssignment.updateMany({
                  where: {
                    organizationId: auth.organizationId,
                    adminId: employee.adminId,
                    storeId: row.storeId,
                    isActive: true,
                  },
                  data: { isActive: false },
                });
              }
            }
          }

          if (employee.adminId) {
            const [remainingOrgRoles, remainingStoreRoles] = await Promise.all([
              tx.organizationRoleAssignment.count({
                where: { adminId: employee.adminId, isActive: true },
              }),
              tx.storeRoleAssignment.count({
                where: { adminId: employee.adminId, isActive: true },
              }),
            ]);
            if (remainingOrgRoles === 0 && remainingStoreRoles === 0) {
              await tx.authSession.updateMany({
                where: { adminId: employee.adminId, revokedAt: null },
                data: { revokedAt: new Date(), revokeReason: "ALL_ROLES_REVOKED" },
              });
            }
          }

          for (const sid of requestedStoreIds) {
            await tx.employeeStoreAssignment.upsert({
              where: {
                organizationId_employeeId_storeId: {
                  organizationId: auth.organizationId,
                  employeeId: employee.id,
                  storeId: sid,
                },
              },
              update: { isActive: true },
              create: {
                organizationId: auth.organizationId,
                employeeId: employee.id,
                storeId: sid,
                isActive: true,
              },
            });
          }

          await recordAudit(tx, request, {
            storeId: bodyParsed.data.primaryStoreId ?? requestedStoreIds[0] ?? null,
            resource: "EMPLOYEE",
            action: "UPDATE",
            entityType: "EmployeeStoreAssignment",
            entityId: employee.id,
            summary: `Updated outlet placements for ${employee.employeeCode}`,
            changes: { storeIds: requestedStoreIds },
          });
        });

        return reply.send({
          success: true,
          message: "Staff outlet placements updated",
          data: {
            employeeId: String(employee.id),
            primaryStoreId: bodyParsed.data.primaryStoreId ? String(bodyParsed.data.primaryStoreId) : null,
            storeIds: requestedStoreIds.map(String),
          },
        });
      } catch (error: any) {
        if (error?.message === "LAST_SUPER_ADMIN") {
          return reply.status(400).send({
            success: false,
            message: "Cannot revoke the last active Super Admin role in the organization",
          });
        }
        if (typeof error?.message === "string" && error.message.startsWith("FORBIDDEN_STORE:")) {
          return reply.status(403).send({
            success: false,
            message: "Not authorized to remove placement from an outlet outside your scope",
          });
        }
        fastify.adminLogger.error(`PUT /admin/staff/placements/update/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while updating placements." });
      }
    }
  );
}

export async function staffRoleAssignmentsRoutes(fastify: FastifyInstance) {
  // RBAC role grants (rejects wrong-scope roles and prevents branch privilege escalation)
  fastify.put(
    "/update/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("ADMIN", "UPDATE")],
      schema: {
        tags: ["Staff", "RBAC"],
        summary: "Assign organization-scoped or outlet-scoped RBAC roles to a staff portal account",
      },
    },
    async (request, reply) => {
      try {
        const empId = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!empId) {
          return reply.status(400).send({ success: false, message: "Invalid staff ID" });
        }

        const bodyParsed = staffRoleAssignmentsSchema.safeParse(request.body);
        if (!bodyParsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid role assignment payload",
            errors: bodyParsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const employee = await fastify.prisma.employee.findFirst({
          where: { id: empId, organizationId: auth.organizationId },
          include: { admin: true },
        });
        if (!employee) {
          return reply.status(404).send({ success: false, message: "Staff member not found" });
        }
        if (!employee.adminId || !employee.admin) {
          return reply.status(400).send({
            success: false,
            message: "Staff member must have an activated portal account before assigning roles",
          });
        }

        const { orgRoleIds, storeGrants } = bodyParsed.data;

        // Only org-wide admins may assign organization-level roles
        if (orgRoleIds !== undefined && !(auth.isOrgWide && auth.orgPermissions.has("ADMIN:UPDATE"))) {
          return reply.status(403).send({
            success: false,
            message: "Only organization-wide administrators can manage organization role grants",
          });
        }

        // Validate org role templates have scope === ORGANIZATION
        if (orgRoleIds && orgRoleIds.length > 0) {
          const roles = await fastify.prisma.role.findMany({
            where: { id: { in: orgRoleIds }, isActive: true, isDeleted: false },
          });
          if (roles.length !== new Set(orgRoleIds).size) {
            return reply.status(400).send({ success: false, message: "One or more organization roles not found" });
          }
          if (roles.some((r) => r.scope !== "ORGANIZATION")) {
            return reply.status(400).send({
              success: false,
              message: "Invalid role scope: store-scoped role cannot be assigned at organization level",
            });
          }
        }

        // Validate store grants: caller authorization per store, store in org, role scope === STORE
        if (storeGrants && storeGrants.length > 0) {
          const uniqueStoreIds = [...new Set(storeGrants.map((g) => g.storeId))];
          const uniqueRoleIds = [...new Set(storeGrants.map((g) => g.roleId))];

          for (const sid of uniqueStoreIds) {
            if (!auth.hasPermission("ADMIN", "UPDATE", sid)) {
              return reply.status(403).send({
                success: false,
                message: `Not authorized to assign roles for outlet ${sid}`,
              });
            }
          }

          const [validStores, roles] = await Promise.all([
            fastify.prisma.store.count({
              where: {
                id: { in: uniqueStoreIds },
                organizationId: auth.organizationId,
                isActive: true,
                archivedAt: null,
              },
            }),
            fastify.prisma.role.findMany({
              where: { id: { in: uniqueRoleIds }, isActive: true, isDeleted: false },
            }),
          ]);

          if (validStores !== uniqueStoreIds.length) {
            return reply.status(400).send({
              success: false,
              message: "One or more outlets are archived or do not belong to this organization",
            });
          }
          if (roles.length !== uniqueRoleIds.length) {
            return reply.status(400).send({ success: false, message: "One or more roles not found" });
          }
          if (roles.some((r) => r.scope !== "STORE")) {
            return reply.status(400).send({
              success: false,
              message: "Invalid role scope: organization-scoped role cannot be assigned at outlet level",
            });
          }
        }

        await fastify.prisma.$transaction(async (tx) => {
          const targetAdminId = employee.adminId!;

          if (orgRoleIds !== undefined) {
            const uniqueOrgRoles = [...new Set(orgRoleIds)];
            const superAdminRole = await tx.role.findUnique({
              where: { roleType: "SUPER_ADMIN" },
              select: { id: true },
            });
            if (superAdminRole && !uniqueOrgRoles.includes(superAdminRole.id)) {
              const otherSuperAdmins = await tx.organizationRoleAssignment.count({
                where: {
                  organizationId: auth.organizationId,
                  roleId: superAdminRole.id,
                  isActive: true,
                  adminId: { not: targetAdminId },
                  admin: { isActive: true, isDeleted: false },
                },
              });
              if (otherSuperAdmins === 0) {
                throw new Error("LAST_SUPER_ADMIN");
              }
            }

            await tx.organizationRoleAssignment.updateMany({
              where: {
                organizationId: auth.organizationId,
                adminId: targetAdminId,
                roleId: { notIn: uniqueOrgRoles },
                isActive: true,
              },
              data: { isActive: false },
            });

            for (const rid of uniqueOrgRoles) {
              await tx.organizationRoleAssignment.upsert({
                where: {
                  organizationId_adminId_roleId: {
                    organizationId: auth.organizationId,
                    adminId: targetAdminId,
                    roleId: rid,
                  },
                },
                update: { isActive: true, assignedByAdminId: auth.adminId },
                create: {
                  organizationId: auth.organizationId,
                  adminId: targetAdminId,
                  roleId: rid,
                  isActive: true,
                  assignedByAdminId: auth.adminId,
                },
              });
            }
          }

          if (storeGrants !== undefined) {
            const existingStoreGrants = await tx.storeRoleAssignment.findMany({
              where: { organizationId: auth.organizationId, adminId: targetAdminId, isActive: true },
            });

            const keepPairs = new Set(storeGrants.map((g) => `${g.storeId}:${g.roleId}`));
            for (const row of existingStoreGrants) {
              if (!keepPairs.has(`${row.storeId}:${row.roleId}`)) {
                if (!auth.hasPermission("ADMIN", "UPDATE", row.storeId)) {
                  throw new Error(`FORBIDDEN_STORE:${row.storeId}`);
                }
                await tx.storeRoleAssignment.update({
                  where: { id: row.id },
                  data: { isActive: false },
                });
              }
            }

            for (const grant of storeGrants) {
              await tx.storeRoleAssignment.upsert({
                where: {
                  storeId_adminId_roleId: {
                    storeId: grant.storeId,
                    adminId: targetAdminId,
                    roleId: grant.roleId,
                  },
                },
                update: {
                  isActive: true,
                  isPrimary: grant.isPrimary,
                  assignedByAdminId: auth.adminId,
                },
                create: {
                  organizationId: auth.organizationId,
                  storeId: grant.storeId,
                  adminId: targetAdminId,
                  roleId: grant.roleId,
                  isPrimary: grant.isPrimary,
                  isActive: true,
                  assignedByAdminId: auth.adminId,
                },
              });

              await tx.employeeStoreAssignment.upsert({
                where: {
                  organizationId_employeeId_storeId: {
                    organizationId: auth.organizationId,
                    employeeId: employee.id,
                    storeId: grant.storeId,
                  },
                },
                update: { isActive: true },
                create: {
                  organizationId: auth.organizationId,
                  employeeId: employee.id,
                  storeId: grant.storeId,
                  isActive: true,
                },
              });
            }
          }

          const [remainingOrgRoles, remainingStoreRoles] = await Promise.all([
            tx.organizationRoleAssignment.count({ where: { adminId: targetAdminId, isActive: true } }),
            tx.storeRoleAssignment.count({ where: { adminId: targetAdminId, isActive: true } }),
          ]);
          if (remainingOrgRoles === 0 && remainingStoreRoles === 0) {
            await tx.authSession.updateMany({
              where: { adminId: targetAdminId, revokedAt: null },
              data: { revokedAt: new Date(), revokeReason: "ALL_ROLES_REVOKED" },
            });
          }

          await recordAudit(tx, request, {
            resource: "ADMIN",
            action: "UPDATE",
            entityType: "Admin",
            entityId: targetAdminId,
            summary: `Updated RBAC role assignments for ${employee.employeeCode}`,
            changes: {
              orgRoleIds: orgRoleIds?.map(String),
              storeGrants: storeGrants?.map((g) => ({
                storeId: String(g.storeId),
                roleId: String(g.roleId),
                isPrimary: g.isPrimary,
              })),
            },
          });
        });

        return reply.send({
          success: true,
          message: "Role assignments updated",
        });
      } catch (error: any) {
        if (error?.message === "LAST_SUPER_ADMIN") {
          return reply.status(400).send({
            success: false,
            message: "Cannot revoke the last active Super Admin role in the organization",
          });
        }
        if (typeof error?.message === "string" && error.message.startsWith("FORBIDDEN_STORE:")) {
          return reply.status(403).send({
            success: false,
            message: "Not authorized to revoke role grants for an outlet outside your scope",
          });
        }
        fastify.adminLogger.error(`PUT /admin/staff/assignments/update/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while updating role assignments.",
        });
      }
    }
  );
}
