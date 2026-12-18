import { FastifyInstance } from "fastify";
import loginRoute from "./login.js";
import refreshRoute from "./refresh.js";
import logoutRoute from "./logout.js";
import meRoute from "./me.js";
import changePasswordRoute from "./changePassword.js";
import brandingRoute from "./branding.js";

async function adminAuthRouteGroup(fastify: FastifyInstance) {
  fastify.register(brandingRoute, { prefix: "/branding" });
  fastify.register(loginRoute, { prefix: "/login" });
  fastify.register(refreshRoute, { prefix: "/refresh" });
  fastify.register(logoutRoute, { prefix: "/logout" });
  fastify.register(meRoute, { prefix: "/me" });
  fastify.register(changePasswordRoute, { prefix: "/change-password" });
}

export default adminAuthRouteGroup;
