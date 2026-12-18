import { FastifyInstance } from "fastify";
import adminAuthRouteGroup from "./auth/index.js";
import adminReportRouteGroup from "./reports/index.js";
import adminStoresRouteGroup from "./stores/index.js";
import adminStaffRouteGroup from "./staff/index.js";
import adminCategoriesRouteGroup from "./categories/index.js";
import adminBrandsRouteGroup from "./brands/index.js";
import adminProductsRouteGroup from "./products/index.js";
import adminSuppliersRouteGroup from "./suppliers/index.js";
import adminCustomersRouteGroup from "./customers/index.js";
import adminOffersRouteGroup from "./offers/index.js";
import adminAuditLogsRouteGroup from "./auditLogs/index.js";
import adminSettingsRouteGroup from "./settings/index.js";
import adminInventoryRouteGroup from "./inventory/index.js";
import adminPosRouteGroup from "./pos/index.js";
import adminCafeRouteGroup from "./cafe/index.js";

async function adminRoutes(fastify: FastifyInstance) {
  fastify.register(adminAuthRouteGroup, { prefix: "/auth" });
  fastify.register(adminStoresRouteGroup, { prefix: "/stores" });
  fastify.register(adminStaffRouteGroup, { prefix: "/staff" });
  fastify.register(adminCategoriesRouteGroup, { prefix: "/categories" });
  fastify.register(adminBrandsRouteGroup, { prefix: "/brands" });
  fastify.register(adminProductsRouteGroup, { prefix: "/products" });
  fastify.register(adminSuppliersRouteGroup, { prefix: "/suppliers" });
  fastify.register(adminCustomersRouteGroup, { prefix: "/customers" });
  fastify.register(adminOffersRouteGroup, { prefix: "/offers" });
  fastify.register(adminAuditLogsRouteGroup, { prefix: "/audit-logs" });
  fastify.register(adminSettingsRouteGroup, { prefix: "/settings" });
  fastify.register(adminInventoryRouteGroup, { prefix: "/inventory" });
  fastify.register(adminPosRouteGroup, { prefix: "/pos" });
  fastify.register(adminCafeRouteGroup, { prefix: "/cafe" });
  fastify.register(adminReportRouteGroup, { prefix: "/report" });
}

export default adminRoutes;
