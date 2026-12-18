import crypto from "crypto";
import { FastifyInstance } from "fastify";
import {
  activateStaffAccountSchema,
  createStaffSchema,
  resetAccountPasswordSchema,
  updateStaffSchema,
} from "../../../schemas/admin/staff/staff.schema.js";
import { isUniqueViolation, parsePositiveIntId, recordAudit } from "../../../utils/audit.js";
import hashUtil from "../../../utils/hashPassword.js";
import { performAdminPasswordReset } from "../../../services/auth/sessionService.js";
import { serializeEmployee } from "./read.js";

export async function staffCreateRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("EMPLOYEE", "CREATE")],
      schema: {
        tags: ["Staff"],
        summary: "Create a staff directory profile and optional outlet placements",
      },
    },
    async (request, reply) => {
      try {
        const parsed = createStaffSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid staff payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const input = parsed.data;
        const targetStoreIds = [
          ...new Set([
            ...input.storeIds,
            ...(input.primaryStoreId ? [input.primaryStoreId] : []),
          ]),
        ];

        // Verify referenced stores belong to caller's org and caller has permission at each store
        if (targetStoreIds.length > 0) {
          for (const sid of targetStoreIds) {
            if (!auth.hasPermission("EMPLOYEE", "CREATE", sid)) {
              return reply.status(403).send({
                success: false,
                message: `Not authorized to place staff at outlet ${sid}`,
              });
            }
          }
          const validStores = await fastify.prisma.store.count({
            where: {
              id: { in: targetStoreIds },
              organizationId: auth.organizationId,
              isActive: true,
              archivedAt: null,
            },
          });
          if (validStores !== targetStoreIds.length) {
            return reply.status(400).send({
              success: false,
              message: "One or more outlets are archived or do not belong to this organization",
            });
          }
        } else if (!auth.orgPermissions.has("EMPLOYEE:CREATE")) {
          return reply.status(400).send({
            success: false,
            message: "Outlet assignment is required for branch-level staff creation",
          });
        }

        const created = await fastify.prisma.$transaction(async (tx) => {
          const emp = await tx.employee.create({
            data: {
              organizationId: auth.organizationId,
              employeeCode: input.employeeCode,
              name: input.name,
              email: input.email ?? null,
              phone: input.phone,
              designation: input.designation ?? null,
              primaryStoreId: input.primaryStoreId ?? null,
              joinedAt: input.joinedAt ? new Date(input.joinedAt) : new Date(),
            },
          });

          for (const sid of targetStoreIds) {
            await tx.employeeStoreAssignment.create({
              data: {
                organizationId: auth.organizationId,
                employeeId: emp.id,
                storeId: sid,
                isActive: true,
              },
            });
          }

          await recordAudit(tx, request, {
            storeId: input.primaryStoreId ?? targetStoreIds[0] ?? null,
            resource: "EMPLOYEE",
            action: "CREATE",
            entityType: "Employee",
            entityId: emp.id,
            summary: `Created staff profile ${emp.employeeCode} (${emp.name})`,
          });

          return tx.employee.findUniqueOrThrow({
            where: { id: emp.id },
            include: {
              storePlacements: {
                where: { isActive: true },
                include: { store: { select: { id: true, code: true, name: true } } },
              },
            },
          });
        });

        return reply.status(201).send({
          success: true,
          message: "Staff profile created",
          data: serializeEmployee(created),
        });
      } catch (error: any) {
        if (isUniqueViolation(error)) {
          return reply.status(409).send({
            success: false,
            message: "Employee code or phone already exists in this organization",
          });
        }
        fastify.adminLogger.error(`POST /admin/staff/create failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while creating staff." });
      }
    }
  );
}

export async function staffUpdateRoutes(fastify: FastifyInstance) {
  fastify.patch(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("EMPLOYEE", "UPDATE")],
      schema: {
        tags: ["Staff"],
        summary: "Update a staff directory profile",
      },
    },
    async (request, reply) => {
      try {
        const empId = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!empId) {
          return reply.status(400).send({ success: false, message: "Invalid staff ID" });
        }

        const bodyParsed = updateStaffSchema.safeParse(request.body);
        if (!bodyParsed.success || Object.keys(bodyParsed.data).length === 0) {
          return reply.status(400).send({ success: false, message: "Invalid or empty staff update payload" });
        }

        const auth = request.auth!;
        const existing = await fastify.prisma.employee.findFirst({
          where: { id: empId, organizationId: auth.organizationId },
          include: {
            storePlacements: { where: { isActive: true } },
            admin: {
              include: {
                orgRoleAssignments: {
                  where: { isActive: true },
                  include: { role: { select: { roleType: true } } },
                },
              },
            },
          },
        });
        if (!existing) {
          return reply.status(404).send({ success: false, message: "Staff member not found" });
        }

        if (existing.adminId && existing.adminId === auth.adminId) {
          return reply.status(400).send({
            success: false,
            message: "You cannot archive your own account",
          });
        }

        if (!auth.orgPermissions.has("EMPLOYEE:ARCHIVE")) {
          const allowedIds = new Set(auth.authorizedStoreIdsFor("EMPLOYEE", "ARCHIVE"));
          const inScope =
            (existing.primaryStoreId && allowedIds.has(existing.primaryStoreId)) ||
            existing.storePlacements.some((p) => allowedIds.has(p.storeId));
          if (!inScope) {
            return reply.status(403).send({
              success: false,
              message: "Access denied for staff outside your outlets",
            });
          }
        }

        const isSuperAdmin = existing.admin?.orgRoleAssignments.some(
          (g) => g.role.roleType === "SUPER_ADMIN"
        );
        if (isSuperAdmin) {
          const otherSuperAdmins = await fastify.prisma.organizationRoleAssignment.count({
            where: {
              organizationId: auth.organizationId,
              isActive: true,
              adminId: { not: existing.adminId! },
              role: { roleType: "SUPER_ADMIN", isActive: true, isDeleted: false },
              admin: { isActive: true, isDeleted: false },
            },
          });
          if (otherSuperAdmins === 0) {
            return reply.status(400).send({
              success: false,
              message: "Cannot archive the last active Super Admin in the organization",
            });
          }
        }

        if (!auth.orgPermissions.has("EMPLOYEE:UPDATE")) {
          const allowedIds = new Set(auth.authorizedStoreIdsFor("EMPLOYEE", "UPDATE"));
          const inScope =
            (existing.primaryStoreId && allowedIds.has(existing.primaryStoreId)) ||
            existing.storePlacements.some((p) => allowedIds.has(p.storeId));
          if (!inScope) {
            return reply.status(403).send({
              success: false,
              message: "Access denied for staff outside your outlets",
            });
          }
        }

        const patch = bodyParsed.data;
        if (patch.primaryStoreId) {
          const store = await fastify.prisma.store.findFirst({
            where: { id: patch.primaryStoreId, organizationId: auth.organizationId },
          });
          if (!store) {
            return reply.status(400).send({ success: false, message: "Primary store not found in organization" });
          }
          if (!auth.hasPermission("EMPLOYEE", "UPDATE", patch.primaryStoreId)) {
            return reply.status(403).send({
              success: false,
              message: "Not authorized to assign primary store outside your scope",
            });
          }
        }

        let joinedAtValue: Date | undefined | null;
        if (patch.joinedAt !== undefined) {
          if (patch.joinedAt === null || patch.joinedAt === "") {
            joinedAtValue = null;
          } else {
            const raw = patch.joinedAt;
            const parsed = new Date(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T00:00:00.000Z` : raw);
            if (Number.isNaN(parsed.getTime())) {
              return reply.status(400).send({
                success: false,
                message: "Invalid joining date",
              });
            }
            joinedAtValue = parsed;
          }
        }

        const updated = await fastify.prisma.$transaction(async (tx) => {
          const emp = await tx.employee.update({
            where: { id: existing.id },
            data: {
              ...(patch.name !== undefined ? { name: patch.name } : {}),
              ...(patch.email !== undefined ? { email: patch.email } : {}),
              ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
              ...(patch.designation !== undefined ? { designation: patch.designation } : {}),
              ...(patch.primaryStoreId !== undefined ? { primaryStoreId: patch.primaryStoreId } : {}),
              ...(joinedAtValue !== undefined
                ? { joinedAt: joinedAtValue ?? new Date() }
                : {}),
            },
          });

          await recordAudit(tx, request, {
            storeId: emp.primaryStoreId,
            resource: "EMPLOYEE",
            action: "UPDATE",
            entityType: "Employee",
            entityId: emp.id,
            summary: `Updated staff profile ${emp.employeeCode}`,
            changes: { updatedFields: Object.keys(patch) },
          });

          return tx.employee.findUniqueOrThrow({
            where: { id: emp.id },
            include: {
              storePlacements: {
                where: { isActive: true },
                include: { store: { select: { id: true, code: true, name: true } } },
              },
            },
          });
        });

        return reply.send({ success: true, message: "Staff profile updated", data: serializeEmployee(updated) });
      } catch (error: any) {
        if (isUniqueViolation(error)) {
          return reply.status(409).send({
            success: false,
            message: "Phone already exists in this organization",
          });
        }
        fastify.adminLogger.error(`PATCH /admin/staff/update/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while updating staff." });
      }
    }
  );
}

export async function staffArchiveRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("EMPLOYEE", "ARCHIVE")],
      schema: {
        tags: ["Staff"],
        summary: "Offboard staff profile and revoke any linked portal account and sessions",
      },
    },
    async (request, reply) => {
      try {
        const empId = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!empId) {
          return reply.status(400).send({ success: false, message: "Invalid staff ID" });
        }

        const auth = request.auth!;
        const existing = await fastify.prisma.employee.findFirst({
          where: { id: empId, organizationId: auth.organizationId },
          include: {
            storePlacements: { where: { isActive: true } },
            admin: {
              include: {
                orgRoleAssignments: {
                  where: { isActive: true },
                  include: { role: { select: { roleType: true } } },
                },
              },
            },
          },
        });
        if (!existing) {
          return reply.status(404).send({ success: false, message: "Staff member not found" });
        }

        if (existing.adminId && existing.adminId === auth.adminId) {
          return reply.status(400).send({
            success: false,
            message: "You cannot archive your own account",
          });
        }

        if (!auth.orgPermissions.has("EMPLOYEE:ARCHIVE")) {
          const allowedIds = new Set(auth.authorizedStoreIdsFor("EMPLOYEE", "ARCHIVE"));
          const inScope =
            (existing.primaryStoreId && allowedIds.has(existing.primaryStoreId)) ||
            existing.storePlacements.some((p) => allowedIds.has(p.storeId));
          if (!inScope) {
            return reply.status(403).send({
              success: false,
              message: "Access denied for staff outside your outlets",
            });
          }
        }

        const isSuperAdmin = existing.admin?.orgRoleAssignments.some(
          (g) => g.role.roleType === "SUPER_ADMIN"
        );
        if (isSuperAdmin) {
          const otherSuperAdmins = await fastify.prisma.organizationRoleAssignment.count({
            where: {
              organizationId: auth.organizationId,
              isActive: true,
              adminId: { not: existing.adminId! },
              role: { roleType: "SUPER_ADMIN", isActive: true, isDeleted: false },
              admin: { isActive: true, isDeleted: false },
            },
          });
          if (otherSuperAdmins === 0) {
            return reply.status(400).send({
              success: false,
              message: "Cannot archive the last active Super Admin in the organization",
            });
          }
        }

        const now = new Date();
        const archived = await fastify.prisma.$transaction(async (tx) => {
          const emp = await tx.employee.update({
            where: { id: existing.id },
            data: { isActive: false, archivedAt: existing.archivedAt ?? now },
          });

          await tx.employeeStoreAssignment.updateMany({
            where: { employeeId: emp.id, isActive: true },
            data: { isActive: false },
          });

          if (emp.adminId) {
            await tx.admin.update({
              where: { id: emp.adminId },
              data: { isActive: false },
            });
            await tx.authSession.updateMany({
              where: { adminId: emp.adminId, revokedAt: null },
              data: { revokedAt: now, revokeReason: "ADMIN_DISABLED" },
            });
            await tx.organizationRoleAssignment.updateMany({
              where: { adminId: emp.adminId, isActive: true },
              data: { isActive: false },
            });
            await tx.storeRoleAssignment.updateMany({
              where: { adminId: emp.adminId, isActive: true },
              data: { isActive: false },
            });
          }

          await recordAudit(tx, request, {
            storeId: emp.primaryStoreId,
            resource: "EMPLOYEE",
            action: "ARCHIVE",
            entityType: "Employee",
            entityId: emp.id,
            summary: `Offboarded staff ${emp.employeeCode}`,
          });

          return emp;
        });

        return reply.send({
          success: true,
          message: "Staff profile offboarded",
          data: { id: String(archived.id), isActive: archived.isActive },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`POST /admin/staff/archive/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while archiving staff." });
      }
    }
  );
}

export async function staffRestoreRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("EMPLOYEE", "ARCHIVE")],
      schema: {
        tags: ["Staff"],
        summary: "Reactivate an archived staff profile (and optionally their login account)",
      },
    },
    async (request, reply) => {
      try {
        const empId = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!empId) {
          return reply.status(400).send({ success: false, message: "Invalid staff ID" });
        }

        const auth = request.auth!;
        const existing = await fastify.prisma.employee.findFirst({
          where: { id: empId, organizationId: auth.organizationId },
          include: { storePlacements: true },
        });
        if (!existing) {
          return reply.status(404).send({ success: false, message: "Staff member not found" });
        }

        if (!auth.orgPermissions.has("EMPLOYEE:ARCHIVE")) {
          const allowedIds = new Set(auth.authorizedStoreIdsFor("EMPLOYEE", "ARCHIVE"));
          const inScope =
            (existing.primaryStoreId && allowedIds.has(existing.primaryStoreId)) ||
            existing.storePlacements.some((p) => allowedIds.has(p.storeId));
          if (!inScope) {
            return reply.status(403).send({
              success: false,
              message: "Access denied for staff outside your outlets",
            });
          }
        }

        const restored = await fastify.prisma.$transaction(async (tx) => {
          const emp = await tx.employee.update({
            where: { id: existing.id },
            data: { isActive: true, archivedAt: null },
          });

          if (emp.adminId) {
            await tx.admin.update({
              where: { id: emp.adminId },
              data: { isActive: true },
            });
          }

          await recordAudit(tx, request, {
            storeId: emp.primaryStoreId,
            resource: "EMPLOYEE",
            action: "UPDATE",
            entityType: "Employee",
            entityId: emp.id,
            summary: `Restored staff ${emp.employeeCode}`,
          });

          return emp;
        });

        return reply.send({
          success: true,
          message: "Staff profile restored",
          data: { id: String(restored.id), isActive: restored.isActive },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`POST /admin/staff/restore/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while restoring staff." });
      }
    }
  );
}

export async function staffActivateAccountRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("ADMIN", "CREATE")],
      schema: {
        tags: ["Staff", "Auth"],
        summary: "Create and link a portal login account for an existing employee",
      },
    },
    async (request, reply) => {
      try {
        const empId = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!empId) {
          return reply.status(400).send({ success: false, message: "Invalid staff ID" });
        }

        const bodyParsed = activateStaffAccountSchema.safeParse(request.body);
        if (!bodyParsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid account activation payload",
            errors: bodyParsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const employee = await fastify.prisma.employee.findFirst({
          where: { id: empId, organizationId: auth.organizationId, isActive: true },
          include: { storePlacements: { where: { isActive: true } } },
        });
        if (!employee) {
          return reply.status(404).send({ success: false, message: "Active staff member not found" });
        }
        if (!auth.orgPermissions.has("ADMIN:CREATE")) {
          const allowedIds = new Set(auth.authorizedStoreIdsFor("ADMIN", "CREATE"));
          const inScope =
            (employee.primaryStoreId && allowedIds.has(employee.primaryStoreId)) ||
            employee.storePlacements.some((p) => allowedIds.has(p.storeId));
          if (!inScope) {
            return reply.status(403).send({
              success: false,
              message: "Access denied for staff outside your outlets",
            });
          }
        }
        if (employee.adminId) {
          return reply.status(409).send({ success: false, message: "Staff member already has a login account" });
        }

        const passwordHash = await hashUtil.hashPassword(bodyParsed.data.password);
        const result = await fastify.prisma.$transaction(async (tx) => {
          const admin = await tx.admin.create({
            data: {
              organizationId: auth.organizationId,
              email: bodyParsed.data.email,
              phone: bodyParsed.data.phone ?? employee.phone,
              name: employee.name,
              password: passwordHash,
              isActive: true,
              isVerified: true,
              mustChangePassword: bodyParsed.data.mustChangePassword,
              tokenVersion: crypto.randomUUID(),
            },
          });

          await tx.employee.update({
            where: { id: employee.id },
            data: { adminId: admin.id, email: bodyParsed.data.email },
          });

          await recordAudit(tx, request, {
            storeId: employee.primaryStoreId,
            resource: "ADMIN",
            action: "CREATE",
            entityType: "Admin",
            entityId: admin.id,
            summary: `Activated login account for ${employee.employeeCode}`,
          });

          return admin;
        });

        return reply.status(201).send({
          success: true,
          message: "Portal account activated",
          data: {
            employeeId: String(employee.id),
            adminId: String(result.id),
            email: result.email,
          },
        });
      } catch (error: any) {
        if (isUniqueViolation(error)) {
          return reply.status(409).send({
            success: false,
            message: "Email or phone is already registered to another portal account",
          });
        }
        fastify.adminLogger.error(`POST /admin/staff/activate-account/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({ success: false, message: "Server error while activating account." });
      }
    }
  );
}

export async function staffResetPasswordRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/:id",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("ADMIN", "UPDATE")],
      schema: {
        tags: ["Staff", "Auth"],
        summary: "Reset a staff member's temporary password and revoke active sessions",
      },
    },
    async (request, reply) => {
      try {
        const empId = parsePositiveIntId((request.params as { id?: unknown }).id);
        if (!empId) {
          return reply.status(400).send({ success: false, message: "Invalid staff ID" });
        }

        const bodyParsed = resetAccountPasswordSchema.safeParse(request.body);
        if (!bodyParsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid password reset payload",
            errors: bodyParsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const employee = await fastify.prisma.employee.findFirst({
          where: { id: empId, organizationId: auth.organizationId },
          include: {
            storePlacements: { where: { isActive: true } },
            admin: {
              include: {
                orgRoleAssignments: { where: { isActive: true } },
              },
            },
          },
        });

        if (!employee || !employee.adminId || !employee.admin || employee.admin.isDeleted) {
          return reply.status(404).send({
            success: false,
            message: "Staff portal account not found",
          });
        }

        if (employee.admin.orgRoleAssignments.length > 0 && !auth.isOrgWide) {
          return reply.status(403).send({
            success: false,
            message: "Only organization-wide administrators can reset organization account passwords",
          });
        }

        if (!auth.orgPermissions.has("ADMIN:UPDATE")) {
          const allowedIds = new Set(auth.authorizedStoreIdsFor("ADMIN", "UPDATE"));
          const inScope =
            (employee.primaryStoreId && allowedIds.has(employee.primaryStoreId)) ||
            employee.storePlacements.some((p) => allowedIds.has(p.storeId));
          if (!inScope) {
            return reply.status(403).send({
              success: false,
              message: "Access denied for staff outside your outlets",
            });
          }
        }

        await performAdminPasswordReset(fastify.prisma, request, {
          targetAdminId: employee.admin.id,
          newPassword: bodyParsed.data.newPassword,
          mustChangePassword: bodyParsed.data.mustChangePassword,
          storeId: employee.primaryStoreId,
          summary: `Admin reset password for ${employee.employeeCode}`,
        });

        return reply.send({
          success: true,
          message: "Temporary password reset",
          data: {
            employeeId: String(employee.id),
            adminId: String(employee.admin.id),
            mustChangePassword: bodyParsed.data.mustChangePassword,
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`POST /admin/staff/reset-password/:id failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while resetting password.",
        });
      }
    }
  );
}

export async function staffAccountResetPasswordRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/reset-password/:adminId",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("ADMIN", "UPDATE")],
      schema: {
        tags: ["Staff", "Auth"],
        summary: "Org-wide admin reset for any portal account (including unlinked legacy accounts)",
      },
    },
    async (request, reply) => {
      try {
        const auth = request.auth!;
        if (!(auth.isOrgWide && auth.orgPermissions.has("ADMIN:UPDATE"))) {
          return reply.status(403).send({
            success: false,
            message: "Only organization-wide administrators can reset unlinked portal accounts",
          });
        }

        const adminId = parsePositiveIntId((request.params as { adminId?: unknown }).adminId);
        if (!adminId) {
          return reply.status(400).send({ success: false, message: "Invalid admin account ID" });
        }

        const bodyParsed = resetAccountPasswordSchema.safeParse(request.body);
        if (!bodyParsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid password reset payload",
            errors: bodyParsed.error.flatten().fieldErrors,
          });
        }

        const targetAdmin = await fastify.prisma.admin.findFirst({
          where: { id: adminId, organizationId: auth.organizationId, isDeleted: false },
        });
        if (!targetAdmin) {
          return reply.status(404).send({ success: false, message: "Portal account not found" });
        }

        await performAdminPasswordReset(fastify.prisma, request, {
          targetAdminId: targetAdmin.id,
          newPassword: bodyParsed.data.newPassword,
          mustChangePassword: bodyParsed.data.mustChangePassword,
          summary: `Org admin reset password for account ${targetAdmin.email}`,
        });

        return reply.send({
          success: true,
          message: "Temporary password reset",
          data: {
            adminId: String(targetAdmin.id),
            mustChangePassword: bodyParsed.data.mustChangePassword,
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(
          `POST /admin/staff/accounts/:adminId/reset-password failed: ${error?.message}`,
          { requestId: request.id }
        );
        return reply.status(500).send({
          success: false,
          message: "Server error while resetting password.",
        });
      }
    }
  );
}
