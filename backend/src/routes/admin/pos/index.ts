import type { FastifyInstance } from "fastify";
import posRegisterRoutes from "./registers.js";
import posSalesRoutes from "./sales.js";
import posReturnsRoutes from "./returns.js";

async function adminPosRouteGroup(fastify: FastifyInstance) {
  fastify.register(posRegisterRoutes, { prefix: "/" });
  fastify.register(posSalesRoutes, { prefix: "/sales" });
  fastify.register(posReturnsRoutes, { prefix: "/returns" });
}

export default adminPosRouteGroup;
