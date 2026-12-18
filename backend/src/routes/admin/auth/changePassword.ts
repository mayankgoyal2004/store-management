import crypto from "crypto";
import { FastifyInstance } from "fastify";
import { changePasswordSchema } from "../../../schemas/admin/auth/auth.schema.js";
import hashUtil from "../../../utils/hashPassword.js";
import {
  generateRawRefreshToken,
  hashRefreshToken,
} from "../../../services/auth/sessionService.js";
import { setRefreshCookie } from "./login.js";

const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

class StaleCredentialConflictError extends Error {}

async function adminChangePasswordRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/",
    {
      preHandler: [fastify.verifySession],
      schema: {
        tags: ["Auth"],
        summary: "Change password (required on first login when mustChangePassword is true)",
        body: {
          type: "object",
          required: ["currentPassword", "newPassword"],
          properties: {
            currentPassword: { type: "string", minLength: 6 },
            newPassword: { type: "string", minLength: 8 },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const parsed = changePasswordSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid password change payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const admin = await fastify.prisma.admin.findUnique({
          where: { id: auth.adminId },
        });

        if (!admin || !admin.isActive || admin.isDeleted) {
          return reply.status(401).send({
            success: false,
            message: "Account unavailable",
          });
        }

        const isCurrentValid = await hashUtil.comparePassword(
          parsed.data.currentPassword,
          admin.password
        );
        if (!isCurrentValid) {
          return reply.status(401).send({
            success: false,
            message: "Current password is incorrect",
          });
        }

        const matchesStoredHash = await hashUtil.comparePassword(
          parsed.data.newPassword,
          admin.password
        );
        if (matchesStoredHash) {
          return reply.status(400).send({
            success: false,
            message: "New password must differ from current password",
          });
        }

        const newPasswordHash = await hashUtil.hashPassword(parsed.data.newPassword);
        const newTokenVersion = crypto.randomUUID();
        const now = new Date();
        const rawRefreshToken = generateRawRefreshToken();
        const refreshHash = hashRefreshToken(rawRefreshToken);

        await fastify.prisma.$transaction(async (tx) => {
          const updated = await tx.admin.updateMany({
            where: {
              id: admin.id,
              tokenVersion: admin.tokenVersion,
              password: admin.password,
              isActive: true,
              isDeleted: false,
            },
            data: {
              password: newPasswordHash,
              mustChangePassword: false,
              tokenVersion: newTokenVersion,
            },
          });

          if (updated.count !== 1) {
            throw new StaleCredentialConflictError(
              "Credentials were updated concurrently"
            );
          }

          // Revoke any other active sessions on password change
          await tx.authSession.updateMany({
            where: {
              adminId: admin.id,
              id: { not: auth.sessionId },
              revokedAt: null,
            },
            data: {
              revokedAt: now,
              revokeReason: "PASSWORD_CHANGED",
            },
          });

          // Rotate refresh token on the current session
          await tx.authRefreshToken.updateMany({
            where: { sessionId: auth.sessionId, consumedAt: null },
            data: { consumedAt: now },
          });

          const session = await tx.authSession.findUniqueOrThrow({
            where: { id: auth.sessionId },
            select: { expiresAt: true },
          });

          await tx.authRefreshToken.create({
            data: {
              sessionId: auth.sessionId,
              tokenHash: refreshHash,
              expiresAt: new Date(
                Math.min(session.expiresAt.getTime(), now.getTime() + REFRESH_TTL_MS)
              ),
            },
          });

          await tx.auditLog.create({
            data: {
              organizationId: auth.organizationId,
              actorAdminId: auth.adminId,
              actorRole: "AUTHENTICATED",
              resource: "AUTH",
              action: "CHANGE_PASSWORD",
              entityType: "Admin",
              entityId: String(auth.adminId),
              requestId: request.id,
              ipAddress: request.ip,
              summary: "User changed password and cleared mustChangePassword",
            },
          });
        });

        const accessToken = fastify.jwt.sign(
          {
            sid: auth.sessionId,
            sub: admin.id,
            orgId: admin.organizationId,
            tv: newTokenVersion,
          },
          { expiresIn: fastify.config.JWT_EXPIRATION }
        );

        setRefreshCookie(reply, rawRefreshToken, fastify.config.NODE_ENV === "production");

        return reply.send({
          success: true,
          message: "Password changed successfully",
          data: {
            accessToken,
            tokenType: "Bearer",
            expiresIn: fastify.config.JWT_EXPIRATION,
            mustChangePassword: false,
          },
        });
      } catch (error: any) {
        if (error instanceof StaleCredentialConflictError) {
          return reply.status(409).send({
            success: false,
            message: "Password was already updated by another request. Please sign in again.",
          });
        }
        fastify.adminLogger.error(`POST /admin/auth/change-password failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while changing password.",
        });
      }
    }
  );
}

export default adminChangePasswordRoutes;
