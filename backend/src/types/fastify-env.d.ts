import "fastify";

declare module "fastify" {
  interface FastifyInstance {
    config: {
      PORT: number;
      NODE_ENV: string;
      APP_NAME: string;
      JWT_SECRET: string;
      JWT_EXPIRATION: string;
      CORS_ORIGINS: string;
    };
  }
}
