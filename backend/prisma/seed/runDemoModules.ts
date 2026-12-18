import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { PrismaClient } from "../../generated/prisma/client.js";
import type { DemoSeedContext, DemoSeedModule } from "./types.js";

const SEED_ROOT = path.dirname(fileURLToPath(import.meta.url));

/** Master/bootstrap/core fixtures — never auto-loaded as domain modules. */
const CORE_DIRS = new Set(["organization", "rbac", "admin", "demo"]);

/**
 * Discovers every `prisma/seed/<domain>/index.ts` that exports `seedDemo`
 * and runs them in `demoOrder` (then name) after the core `demo/` fixtures.
 */
export async function runDemoDomainModules(
  prisma: PrismaClient,
  ctx: DemoSeedContext,
): Promise<void> {
  const entries = fs.readdirSync(SEED_ROOT, { withFileTypes: true });
  const dirs = entries
    .filter((e) => e.isDirectory() && !CORE_DIRS.has(e.name) && !e.name.startsWith("_"))
    .map((e) => e.name);

  const loaded: { name: string; order: number; run: DemoSeedModule["seedDemo"] }[] = [];

  for (const name of dirs) {
    const indexTs = path.join(SEED_ROOT, name, "index.ts");
    const indexJs = path.join(SEED_ROOT, name, "index.js");
    const candidate = fs.existsSync(indexTs)
      ? indexTs
      : fs.existsSync(indexJs)
        ? indexJs
        : null;
    if (!candidate) continue;

    const mod = (await import(pathToFileURL(candidate).href)) as DemoSeedModule;
    if (typeof mod.seedDemo !== "function") continue;

    loaded.push({
      name: mod.demoName ?? name,
      order: typeof mod.demoOrder === "number" ? mod.demoOrder : 100,
      run: mod.seedDemo,
    });
  }

  loaded.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

  if (loaded.length === 0) {
    console.log("ℹ️  No demo domain modules found (export seedDemo to opt in).");
    return;
  }

  for (const m of loaded) {
    console.log(`→ Demo module: ${m.name}`);
    await m.run(prisma, ctx);
  }

  console.log(
    `✅ Demo domain modules complete (${loaded.length}): ${loaded.map((m) => m.name).join(", ")}`,
  );
}
