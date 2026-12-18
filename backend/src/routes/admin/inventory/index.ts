import { FastifyInstance } from "fastify";
import inventoryReadRoutes from "./read.js";
import inventoryWriteRoutes from "./write.js";

async function adminInventoryRouteGroup(fastify: FastifyInstance) {
  fastify.register(inventoryReadRoutes);
  fastify.register(inventoryWriteRoutes);
}

export default adminInventoryRouteGroup;
