import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const wwwEntry = path.resolve(__dirname, "../../bin/www.js");

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr === "string") {
        srv.close(() => reject(new Error("Failed to allocate ephemeral port")));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
  });
}

async function runSmoke() {
  const port = await getFreePort();
  const child = spawn(process.execPath, [wwwEntry], {
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  try {
    const deadline = Date.now() + 10_000;
    let healthy = false;

    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        throw new Error(`Server exited prematurely (${child.exitCode}): ${stderr}`);
      }
      try {
        const res = await fetch(`http://127.0.0.1:${port}/`);
        if (res.ok) {
          const json = (await res.json()) as { success?: boolean; status?: string };
          if (json.success === true && json.status === "healthy") {
            healthy = true;
            break;
          }
        }
      } catch {
        // Server still starting
      }
      await new Promise((r) => setTimeout(r, 150));
    }

    if (!healthy) {
      throw new Error(`Startup smoke check timed out on port ${port}. stderr=${stderr}`);
    }

    console.log(`✅ Compiled backend startup smoke test passed on port ${port}`);
  } finally {
    child.kill("SIGTERM");
    await new Promise((r) => {
      child.once("exit", r);
      setTimeout(r, 1500);
    });
  }
}

runSmoke().catch((err) => {
  console.error("❌ Startup smoke test failed:", err);
  process.exit(1);
});
