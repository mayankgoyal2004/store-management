import { FastifyInstance } from "fastify";
import categoryReadRoutes from "./read.js";
import {
  categoryArchiveRoutes,
  categoryCreateRoutes,
  categoryDeleteRoutes,
  categoryRestoreRoutes,
  categoryUpdateRoutes,
} from "./write.js";

async function adminCategoriesRouteGroup(fastify: FastifyInstance) {
  fastify.register(categoryReadRoutes, { prefix: "/read" });
  fastify.register(categoryCreateRoutes, { prefix: "/create" });
  fastify.register(categoryUpdateRoutes, { prefix: "/update" });
  fastify.register(categoryArchiveRoutes, { prefix: "/archive" });
  fastify.register(categoryRestoreRoutes, { prefix: "/restore" });
  fastify.register(categoryDeleteRoutes, { prefix: "/delete" });
}

export default adminCategoriesRouteGroup;
