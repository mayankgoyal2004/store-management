import { FastifyInstance } from "fastify";
import storeReadRoutes from "./read.js";
import {
  storeArchiveRoutes,
  storeCreateRoutes,
  storeRestoreRoutes,
  storeUpdateRoutes,
} from "./write.js";
import storeProductRoutes from "./products.js";

async function adminStoresRouteGroup(fastify: FastifyInstance) {
  fastify.register(storeReadRoutes, { prefix: "/read" });
  fastify.register(storeCreateRoutes, { prefix: "/create" });
  fastify.register(storeUpdateRoutes, { prefix: "/update" });
  fastify.register(storeArchiveRoutes, { prefix: "/archive" });
  fastify.register(storeRestoreRoutes, { prefix: "/restore" });
  fastify.register(storeProductRoutes, { prefix: "/products" });
}

export default adminStoresRouteGroup;
