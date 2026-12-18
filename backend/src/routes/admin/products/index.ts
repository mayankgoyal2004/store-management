import { FastifyInstance } from "fastify";
import productReadRoutes from "./read.js";
import {
  productArchiveRoutes,
  productCreateRoutes,
  productDeleteRoutes,
  productImportRoutes,
  productRestoreRoutes,
  productUpdateRoutes,
} from "./write.js";

async function adminProductsRouteGroup(fastify: FastifyInstance) {
  fastify.register(productReadRoutes, { prefix: "/read" });
  fastify.register(productCreateRoutes, { prefix: "/create" });
  fastify.register(productImportRoutes, { prefix: "/import" });
  fastify.register(productUpdateRoutes, { prefix: "/update" });
  fastify.register(productArchiveRoutes, { prefix: "/archive" });
  fastify.register(productRestoreRoutes, { prefix: "/restore" });
  fastify.register(productDeleteRoutes, { prefix: "/delete" });
}

export default adminProductsRouteGroup;
