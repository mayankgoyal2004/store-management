import type { PrismaClient, RoleType } from "../../generated/prisma/client.js";

/**
 * Shared context for master + demo domain seed modules.
 *
 * Convention for `prisma/seed/<domain>/index.ts`:
 * - Export `seedMaster(prisma, ctx)` — picked up by `npm run db:seed` (master data)
 * - Export `seedDemo(prisma, ctx)` — picked up by `npm run db:seed -- --demo`
 * - Optionally export `masterOrder` / `demoOrder` (number, lower runs first; default 100)
 * - Optionally export `masterName` / `demoName` (log labels)
 *
 * Core folders (`organization`, `rbac`, `admin`, `demo`) are never auto-discovered.
 * Legacy domain folders without these exports are skipped safely.
 */
export type MasterSeedContext = {
  organization: { id: number; code: string; name: string };
  roleMap: Map<RoleType, number>;
};

export type DemoSeedContext = {
  organization: { id: number; code: string };
  roleMap: Map<RoleType, number>;
};

export type MasterSeedModule = {
  seedMaster: (prisma: PrismaClient, ctx: MasterSeedContext) => Promise<unknown>;
  masterOrder?: number;
  masterName?: string;
};

export type DemoSeedModule = {
  seedDemo: (prisma: PrismaClient, ctx: DemoSeedContext) => Promise<unknown>;
  demoOrder?: number;
  demoName?: string;
};
