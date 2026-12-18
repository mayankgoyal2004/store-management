import { FastifyInstance } from "fastify";
import brandReadRoutes from "./read.js";
import {
  brandArchiveRoutes,
  brandCreateRoutes,
  brandDeleteRoutes,
  brandRestoreRoutes,
  brandUpdateRoutes,
} from "./write.js";

async function adminBrandsRouteGroup(fastify: FastifyInstance) {
  fastify.register(brandReadRoutes, { prefix: "/read" });
  fastify.register(brandCreateRoutes, { prefix: "/create" });
  fastify.register(brandUpdateRoutes, { prefix: "/update" });
  fastify.register(brandArchiveRoutes, { prefix: "/archive" });
  fastify.register(brandRestoreRoutes, { prefix: "/restore" });
  fastify.register(brandDeleteRoutes, { prefix: "/delete" });
}

export default adminBrandsRouteGroup;
