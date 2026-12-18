import "dotenv/config";
import { prisma } from "../../src/lib/prisma.js";
import { seedOrganization } from "./organization/index.js";
import { seedRbac } from "./rbac/index.js";
import { seedBootstrapAdmin } from "./admin/index.js";
import { seedDemo } from "./demo/index.js";
import { runMasterDomainModules } from "./runMasterModules.js";
import { runDemoDomainModules } from "./runDemoModules.js";

function hasBootstrapCredentials(): boolean {
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  return Boolean(email && password);
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const isProd = args.has("--prod");
  const requireBootstrapAdmin = args.has("--bootstrap-admin");
  const includeDemo = args.has("--demo");

  if (isProd && includeDemo) {
    throw new Error("Production seed (--prod) cannot be combined with --demo.");
  }

  console.log(isProd ? "→ [PROD] Master: organization" : "→ Master: organization");
  const organization = await seedOrganization(prisma);

  console.log("→ Master: RBAC roles & permissions");
  const { roleMap } = await seedRbac(prisma);

  // Owner login is part of master data when env credentials exist.
  // `--bootstrap-admin` makes credentials mandatory (fails if missing).
  const shouldBootstrap = requireBootstrapAdmin || hasBootstrapCredentials();
  if (shouldBootstrap) {
    console.log("→ Master: bootstrap Super Admin (create-only)");
    await seedBootstrapAdmin(prisma, { organizationId: organization.id, roleMap });
  } else {
    console.log(
      "ℹ️  Bootstrap admin skipped (set BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD, or pass --bootstrap-admin)."
    );
  }

  // Every prisma/seed/<domain>/ that exports seedMaster
  await runMasterDomainModules(prisma, {
    organization: {
      id: organization.id,
      code: organization.code,
      name: organization.name,
    },
    roleMap,
  });

  if (!isProd && includeDemo) {
    console.log("→ Demo: core fixtures");
    await seedDemo(prisma, { organization, roleMap });
    await runDemoDomainModules(prisma, {
      organization: { id: organization.id, code: organization.code },
      roleMap,
    });
  }

  console.log(
    isProd
      ? "✅ Production seed complete (master organization + RBAC + Super Admin only, zero demo data)."
      : includeDemo
        ? "✅ Seed complete (master + owner login when configured + demo)."
        : "✅ Seed complete (master data + owner login when configured)."
  );
}

main()
  .catch((e) => {
    console.error("❌ Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
