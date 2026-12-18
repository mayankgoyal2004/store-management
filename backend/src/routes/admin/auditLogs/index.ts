import { FastifyInstance } from "fastify";
import auditLogReadRoutes from "./read.js";

async function adminAuditLogsRouteGroup(fastify: FastifyInstance) {
  fastify.register(auditLogReadRoutes, { prefix: "/read" });
}

export default adminAuditLogsRouteGroup;
