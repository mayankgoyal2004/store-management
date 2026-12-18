import { FastifyInstance, FastifyRequest } from "fastify";
import {
  REFRESH_COOKIE_NAME,
  rotateRefreshSession,
} from "../../../services/auth/sessionService.js";
import { setRefreshCookie } from "./login.js";

export function isTrustedOrigin(fastify: FastifyInstance, request: FastifyRequest): boolean {
  const origin = request.headers.origin;
  if (!origin) return true;
  const allowed = fastify.config.CORS_ORIGINS.split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  return allowed.includes(origin);
}

async function adminRefreshRoutes(fastify: FastifyInstance) {
  fastify.post(
    "/",
    {
      schema: {
        tags: ["Auth"],
        summary: "Rotate refresh token cookie and issue a new access token",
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

        const rawRefreshToken = request.cookies?.[REFRESH_COOKIE_NAME];
        if (!rawRefreshToken) {
          return reply.status(401).send({
            success: false,
            message: "Refresh session missing",
          });
        }

        const result = await rotateRefreshSession(fastify, {
          rawRefreshToken,
          ipAddress: request.ip,
          requestId: request.id,
        });

        if (!result.ok) {
          reply.clearCookie(REFRESH_COOKIE_NAME, { path: "/admin/auth" });
          return reply.status(401).send({
            success: false,
            message: "Refresh session invalid or expired",
          });
        }

        setRefreshCookie(
          reply,
          result.rawRefreshToken,
          fastify.config.NODE_ENV === "production"
        );

        return reply.send({
          success: true,
          message: "Session refreshed",
          data: {
            accessToken: result.accessToken,
            tokenType: "Bearer",
            expiresIn: fastify.config.JWT_EXPIRATION,
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`Token refresh failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error during session refresh.",
        });
      }
    }
  );
}

export default adminRefreshRoutes;
