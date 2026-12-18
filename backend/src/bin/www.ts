import "dotenv/config";
import buildApp from "../app.js";

const start = async () => {
  try {
    const fastify = await buildApp();
    const port = fastify.config.PORT ?? 3000;

    const address = await fastify.listen({ port, host: "0.0.0.0" });
    console.log(`🚀 Server running on ${address}`);
  } catch (err) {
    console.error("❌ Server failed to start:", err);
    process.exit(1);
  }
};

start();
