import Fastify from "fastify";
import fastifyView from "@fastify/view";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import fastifyEnv from "@fastify/env";
import fastifyJwt from "@fastify/jwt";
import formbody from "@fastify/formbody";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import pug from "pug";
import swagger from "@fastify/swagger";
import swaggerUI from "@fastify/swagger-ui";

import { adminLogs as AdminLogger } from "./services/logger/contextLogger.js";
import adminRouteGroup from "./routes/admin/index.js";
import authPlugin from "./plugins/authPlugin.js";
import prismaPlugin from "./plugins/prismaPlugin.js";
import utilsPlugin from "./plugins/utilsPlugin.js";
import commonRoutes from "./routes/common/index.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function resolveEnvPath(): string | undefined {
  const cwdEnv = path.resolve(process.cwd(), ".env");
  if (fs.existsSync(cwdEnv)) return cwdEnv;
  const twoUpEnv = path.resolve(__dirname, "../../.env");
  if (fs.existsSync(twoUpEnv)) return twoUpEnv;
  const oneUpEnv = path.resolve(__dirname, "../.env");
  if (fs.existsSync(oneUpEnv)) return oneUpEnv;
  return undefined;
}

async function buildApp() {
  const fastify = Fastify({
    logger: {
      level: "info",
    },
  });

  const envSchema = {
    type: "object",
    required: ["PORT", "JWT_SECRET"],
    properties: {
      PORT: { type: "number", default: 3000 },
      NODE_ENV: { type: "string", default: "development" },
      APP_NAME: { type: "string", default: "FreshMart-ERP-API" },
      JWT_SECRET: { type: "string" },
      JWT_EXPIRATION: { type: "string", default: "15m" },
      CORS_ORIGINS: { type: "string", default: "http://localhost:5173" },
    },
  };

  const envPath = resolveEnvPath();
  await fastify.register(fastifyEnv, {
    dotenv: envPath ? { path: envPath } : true,
    schema: envSchema,
  });

  if (!fastify.config.JWT_SECRET || fastify.config.JWT_SECRET.trim().length < 16) {
    throw new Error("JWT_SECRET must be configured with at least 16 characters");
  }

  const allowedOrigins = fastify.config.CORS_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  fastify.register(cookie);
  fastify.register(authPlugin);
  fastify.register(prismaPlugin);
  fastify.register(utilsPlugin);

  fastify.register(fastifyJwt, {
    secret: fastify.config.JWT_SECRET,
  });

  fastify.register(cors, {
    origin: (origin, cb) => {
      if (!origin || allowedOrigins.includes(origin)) {
        cb(null, true);
        return;
      }
      cb(new Error("Origin not allowed by CORS"), false);
    },
    methods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE"],
    credentials: true,
  });

  fastify.register(fastifyView, {
    engine: { pug },
    root: path.join(__dirname, "views"),
    includeViewExtension: true,
  });

  fastify.get("/", async () => {
    return {
      success: true,
      status: "healthy",
      service: fastify.config.APP_NAME,
      timestamp: new Date().toISOString(),
    };
  });

  fastify.register(swagger, {
    mode: "dynamic",
    openapi: {
      openapi: "3.0.0",
      info: {
        title: "FreshMart ERP & POS API",
        version: "1.0.0",
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "JWT",
          },
        },
      },
      security: [{ bearerAuth: [] }],
    },
  });

  fastify.register(swaggerUI, {
    routePrefix: "/docs",
    uiConfig: {
      docExpansion: "none",
      deepLinking: true,
      persistAuthorization: true,
    },
  });

  fastify.register(formbody);

  fastify.addHook("onRequest", async (req) => {
    if (req.url.startsWith("/docs")) {
      AdminLogger.info(`Swagger docs viewed from: ${req.ip}`);
    }
  });

  // Register routes
  fastify.register(adminRouteGroup, { prefix: "/admin" });
  fastify.register(commonRoutes);

  await fastify.ready();

  return fastify;
}

export default buildApp;
