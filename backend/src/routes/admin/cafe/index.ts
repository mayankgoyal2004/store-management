import type { FastifyInstance } from "fastify";
import cafeMenuRoutes from "./menu.js";
import cafeSalesRoutes from "./sales.js";

async function adminCafeRouteGroup(fastify: FastifyInstance) {
  await fastify.register(cafeMenuRoutes);
  await fastify.register(cafeSalesRoutes);
}

export default adminCafeRouteGroup;
