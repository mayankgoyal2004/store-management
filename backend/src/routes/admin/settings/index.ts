import type { FastifyInstance } from "fastify";
import settingsReadRoutes from "./read.js";
import settingsWriteRoutes from "./write.js";

async function adminSettingsRouteGroup(fastify: FastifyInstance) {
  fastify.register(settingsReadRoutes, { prefix: "/read" });
  fastify.register(settingsWriteRoutes, { prefix: "/update" });
}

export default adminSettingsRouteGroup;
