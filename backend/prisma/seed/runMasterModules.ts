import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { PrismaClient } from "../../generated/prisma/client.js";
import type { MasterSeedContext, MasterSeedModule } from "./types.js";

const SEED_ROOT = path.dirname(fileURLToPath(import.meta.url));

/** Core fixtures — orchestrated explicitly, never auto-loaded as domain modules. */
const CORE_DIRS = new Set(["organization", "rbac", "admin", "demo"]);

/**
 * Discovers every `prisma/seed/<domain>/index.ts` that exports `seedMaster`
 * and runs them in `masterOrder` (then name) after organization + RBAC (+ optional owner).
 */
export async function runMasterDomainModules(
  prisma: PrismaClient,
  ctx: MasterSeedContext
): Promise<void> {
  const entries = fs.readdirSync(SEED_ROOT, { withFileTypes: true });
  const dirs = entries
    .filter((e) => e.isDirectory() && !CORE_DIRS.has(e.name) && !e.name.startsWith("_"))
    .map((e) => e.name);

  const loaded: { name: string; order: number; run: MasterSeedModule["seedMaster"] }[] = [];

  for (const name of dirs) {
    const indexTs = path.join(SEED_ROOT, name, "index.ts");
    const indexJs = path.join(SEED_ROOT, name, "index.js");
    const candidate = fs.existsSync(indexTs)
      ? indexTs
      : fs.existsSync(indexJs)
        ? indexJs
        : null;
    if (!candidate) continue;

    const mod = (await import(pathToFileURL(candidate).href)) as MasterSeedModule;
    if (typeof mod.seedMaster !== "function") continue;

    loaded.push({
      name: mod.masterName ?? name,
      order: typeof mod.masterOrder === "number" ? mod.masterOrder : 100,
      run: mod.seedMaster,
    });
  }

  loaded.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

  if (loaded.length === 0) {
    console.log("ℹ️  No master domain modules found (export seedMaster to opt in).");
    return;
  }

  for (const m of loaded) {
    console.log(`→ Master module: ${m.name}`);
    await m.run(prisma, ctx);
  }

  console.log(
    `✅ Master domain modules complete (${loaded.length}): ${loaded.map((m) => m.name).join(", ")}`
  );
}
