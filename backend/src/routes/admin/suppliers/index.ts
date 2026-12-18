import { FastifyInstance } from "fastify";
import supplierReadRoutes from "./read.js";
import {
  supplierArchiveRoutes,
  supplierCreateRoutes,
  supplierUpdateRoutes,
} from "./write.js";

async function adminSuppliersRouteGroup(fastify: FastifyInstance) {
  fastify.register(supplierReadRoutes, { prefix: "/read" });
  fastify.register(supplierCreateRoutes, { prefix: "/create" });
  fastify.register(supplierUpdateRoutes, { prefix: "/update" });
  fastify.register(supplierArchiveRoutes, { prefix: "/archive" });
}

export default adminSuppliersRouteGroup;
