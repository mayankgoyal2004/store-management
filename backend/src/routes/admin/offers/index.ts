import { FastifyInstance } from "fastify";
import offerReadRoutes from "./read.js";
import {
  offerArchiveRoutes,
  offerCreateRoutes,
  offerUpdateRoutes,
} from "./write.js";

async function adminOffersRouteGroup(fastify: FastifyInstance) {
  fastify.register(offerReadRoutes, { prefix: "/read" });
  fastify.register(offerCreateRoutes, { prefix: "/create" });
  fastify.register(offerUpdateRoutes, { prefix: "/update" });
  fastify.register(offerArchiveRoutes, { prefix: "/archive" });
}

export default adminOffersRouteGroup;
