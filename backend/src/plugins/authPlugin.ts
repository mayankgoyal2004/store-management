import fp from "fastify-plugin";
import { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { Action, Resource } from "../../generated/prisma/client.js";
import { adminLogs as AdminLogger } from "../services/logger/contextLogger.js";
import { resolveEffectiveAuth } from "../services/auth/sessionService.js";

const swaggerSafePaths = ["/docs", "/swagger"];
const passwordChangeAllowedPaths = new Set([
  "/admin/auth/me",
  "/admin/auth/logout",
  "/admin/auth/refresh",
  "/admin/auth/change-password",
]);

async function authPlugin(fastify: FastifyInstance) {
  fastify.decorate(
    "verifySession",
    async function verifySession(request: FastifyRequest, reply: FastifyReply) {
      try {
        if (swaggerSafePaths.some((p) => request.url.startsWith(p))) {
          return;
        }

        const authHeader = request.headers.authorization;
        if (!authHeader?.startsWith("Bearer ")) {
          return reply.status(401).send({
            success: false,
            message: "Authentication required",
          });
        }

        const decoded = await request.jwtVerify<{
          sid: string;
          sub: number;
          orgId: number;
          tv: string;
        }>();

        if (!decoded?.sid || !decoded?.sub) {
          return reply.status(401).send({
            success: false,
            message: "Invalid or expired token",
          });
        }

        const resolved = await resolveEffectiveAuth(
          fastify.prisma,
          decoded.sub,
          decoded.sid,
          decoded.tv
        );
        if (!resolved.ok) {
          return reply.status(401).send({
            success: false,
            message: "Session is invalid or revoked",
          });
        }

        const routePath = (request.routeOptions?.url || request.url.split("?")[0]).replace(
          /\/+$/,
          ""
        );
        if (
          resolved.auth.mustChangePassword &&
          !passwordChangeAllowedPaths.has(routePath)
        ) {
          return reply.status(403).send({
            success: false,
            code: "PASSWORD_CHANGE_REQUIRED",
            message: "Password change required before accessing workspace resources",
          });
        }

        request.auth = resolved.auth;
      } catch (error: any) {
        AdminLogger.warn("Session verification failed", {
          requestId: request.id,
          error: error?.message,
        });
        return reply.status(401).send({
          success: false,
          message: "Invalid or expired token",
        });
      }
    }
  );

  fastify.decorate(
    "authorizeAction",
    function authorizeAction(
      resource: Resource,
      action: Action,
      resolveStoreId?: (request: FastifyRequest) => number | null | undefined
    ) {
      return async function (request: FastifyRequest, reply: FastifyReply) {
        if (swaggerSafePaths.some((p) => request.url.startsWith(p))) {
          return;
        }

        const auth = request.auth;
        if (!auth) {
          return reply.status(401).send({
            success: false,
            message: "Authentication required",
          });
        }

        const targetStoreId = resolveStoreId ? resolveStoreId(request) : undefined;
        if (resolveStoreId && (targetStoreId === null || Number.isNaN(targetStoreId))) {
          return reply.status(400).send({
            success: false,
            message: "Invalid outlet identifier",
          });
        }

        if (!auth.hasPermission(resource, action, targetStoreId)) {
          AdminLogger.warn("Permission denied", {
            requestId: request.id,
            adminId: auth.adminId,
            resource,
            action,
            targetStoreId,
          });
          return reply.status(403).send({
            success: false,
            message: "Access denied for this action or outlet",
          });
        }
      };
    }
  );
}

export default fp(authPlugin, {
  name: "auth-plugin",
});
