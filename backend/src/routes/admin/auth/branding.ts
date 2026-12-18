import { FastifyInstance } from "fastify";

async function brandingRoute(fastify: FastifyInstance) {
  fastify.get(
    "/",
    {
      schema: {
        tags: ["Auth"],
        summary: "Get public organization brand name and logo for login screen",
      },
    },
    async (_request, reply) => {
      const org = await fastify.prisma.organization.findFirst({
        where: { isActive: true },
        orderBy: { id: "asc" },
        select: { name: true, brandName: true, brandLogoUrl: true },
      });

      return reply.send({
        success: true,
        data: {
          name: org?.name ?? "FreshMart ERP",
          brandName: org?.brandName ?? org?.name ?? "FreshMart ERP",
          brandLogoUrl: org?.brandLogoUrl ?? null,
        },
      });
    }
  );
}

export default brandingRoute;
