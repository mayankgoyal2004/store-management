import { FastifyInstance } from "fastify";
import customerReadRoutes from "./read.js";
import {
  customerArchiveRoutes,
  customerCreateRoutes,
  customerRestoreRoutes,
  customerUpdateRoutes,
} from "./write.js";

async function adminCustomersRouteGroup(fastify: FastifyInstance) {
  fastify.register(customerReadRoutes, { prefix: "/read" });
  fastify.register(customerCreateRoutes, { prefix: "/create" });
  fastify.register(customerUpdateRoutes, { prefix: "/update" });
  fastify.register(customerArchiveRoutes, { prefix: "/archive" });
  fastify.register(customerRestoreRoutes, { prefix: "/restore" });
}

export default adminCustomersRouteGroup;
