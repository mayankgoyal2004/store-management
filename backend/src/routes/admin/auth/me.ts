import { FastifyInstance } from "fastify";

async function adminMeRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/",
    {
      preHandler: [fastify.verifySession],
      schema: {
        tags: ["Auth"],
        summary: "Get current authenticated user, accessible outlets, and effective permissions",
      },
    },
    async (request, reply) => {
      try {
        const auth = request.auth!;
        const org = await fastify.prisma.organization.findUniqueOrThrow({
          where: { id: auth.organizationId },
            select: {
              id: true,
              code: true,
              name: true,
              brandName: true,
              brandLogoUrl: true,
              tagline: true,
              phone: true,
              currency: true,
              timezone: true,
              businessDayCutoffMinute: true,
              receiptHeader: true,
              receiptFooter: true,
              printerWidth: true,
              printCopies: true,
              autoPrintReceipt: true,
            },
          });

        return reply.send({
          success: true,
          data: {
            user: {
              id: String(auth.adminId),
              name: auth.name,
              email: auth.email,
              mustChangePassword: auth.mustChangePassword,
            },
            organization: {
              id: String(org.id),
              code: org.code,
              name: org.name,
              brandName: org.brandName?.trim() || org.name,
              brandLogoUrl: org.brandLogoUrl,
              tagline: org.tagline,
              phone: org.phone,
              currency: org.currency,
              timezone: org.timezone,
              businessDayCutoffMinute: org.businessDayCutoffMinute,
              receiptHeader: org.receiptHeader,
              receiptFooter: org.receiptFooter,
              printerWidth: org.printerWidth as "58mm" | "80mm",
              printCopies: org.printCopies,
              autoPrintReceipt: org.autoPrintReceipt,
            },
            isOrgWide: auth.isOrgWide,
            orgRoles: auth.orgRoles,
            orgPermissions: [...auth.orgPermissions].sort(),
            accessibleStores: auth.accessibleStores.map((s) => ({
              ...s,
              id: String(s.id),
            })),
          },
        });
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/auth/me failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while loading user context.",
        });
      }
    }
  );
}

export default adminMeRoutes;
