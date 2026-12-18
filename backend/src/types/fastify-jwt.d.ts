import "@fastify/jwt";

declare module "@fastify/jwt" {
  interface FastifyJWT {
    payload: {
      sid: string;
      sub: number;
      orgId: number;
      tv: string;
    };
    user: {
      sid: string;
      sub: number;
      orgId: number;
      tv: string;
    };
  }
}
