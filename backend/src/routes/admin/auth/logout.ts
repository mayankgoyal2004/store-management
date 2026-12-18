import { FastifyInstance } from "fastify";
import {
  hashRefreshToken,
  REFRESH_COOKIE_NAME,
} from "../../../services/auth/sessionService.js";
import { isTrustedOrigin } from "./refresh.js";

async function adminLogoutRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/",
    {
      schema: {
        tags: ["Auth"],
        summary: "Revoke active auth session and clear refresh cookie",
      },
    },
    async (request, reply) => {
      try {
        if (!isTrustedOrigin(fastify, request)) {
          return reply.status(403).send({
            success: false,
            message: "Untrusted origin",
          });
        }

        let targetSessionId: string | undefined;

        const authHeader = request.headers.authorization;
        if (authHeader?.startsWith("Bearer ")) {
          try {
            const decoded = await request.jwtVerify<{ sid?: string }>();
            targetSessionId = decoded?.sid;
          } catch {
            // Fall back to refresh cookie
          }
        }

        if (!targetSessionId) {
          const rawCookie = request.cookies?.[REFRESH_COOKIE_NAME];
          if (rawCookie) {
            const tokenRow = await fastify.prisma.authRefreshToken.findUnique({
              where: { tokenHash: hashRefreshToken(rawCookie) },
              select: { sessionId: true },
            });
            targetSessionId = tokenRow?.sessionId;
          }
        }

        if (targetSessionId) {
          const session = await fastify.prisma.authSession.findUnique({
            where: { id: targetSessionId },
            select: { id: true, organizationId: true, adminId: true, revokedAt: true },
          });

          if (session && !session.revokedAt) {
            await fastify.prisma.$transaction(async (tx) => {
              await tx.authSession.update({
                where: { id: session.id },
                data: { revokedAt: new Date(), revokeReason: "LOGOUT" },
              });
              await tx.auditLog.create({
                data: {
                  organizationId: session.organizationId,
                  actorAdminId: session.adminId,
                  actorRole: "AUTHENTICATED",
                  resource: "AUTH",
                  action: "LOGOUT",
                  entityType: "AuthSession",
                  entityId: session.id,
                  requestId: request.id,
                  ipAddress: request.ip,
                  summary: "User signed out",
                },
              });
            });
          }
        }

        reply.clearCookie(REFRESH_COOKIE_NAME, { path: "/admin/auth" });

        return reply.send({
          success: true,
          message: "Logged out successfully",
        });
      } catch (error: any) {
        fastify.adminLogger.error(`Logout failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error during logout.",
        });
      }
    }
  );
}

export default adminLogoutRoutes;
