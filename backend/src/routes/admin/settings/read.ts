import type { FastifyInstance } from "fastify";
import type { Organization } from "../../../../generated/prisma/client.js";

export function serializeSettings(org: Organization) {
  return {
    organizationId: String(org.id),
    businessName: org.name,
    brandName: org.brandName?.trim() || org.name,
    brandLogoUrl: org.brandLogoUrl,
    tagline: org.tagline,
    gstin: org.gstin,
    phone: org.phone,
    email: org.email,
    currency: org.currency || "INR",
    timezone: org.timezone || "Asia/Kolkata",
    defaultGstRate: Number(org.defaultGstRate),
    invoicePrefix: org.invoicePrefix,
    nextInvoiceNumber: org.nextInvoiceNumber,
    receiptHeader: org.receiptHeader,
    receiptFooter: org.receiptFooter,
    barcodeFormat: org.barcodeFormat as "EAN-13" | "CODE-128",
    barcodePrefix: org.barcodePrefix,
    printerWidth: org.printerWidth as "58mm" | "80mm",
    printCopies: org.printCopies,
    autoPrintReceipt: org.autoPrintReceipt,
    lowStockAlertEnabled: org.lowStockAlertEnabled,
    expiryAlertEnabled: org.expiryAlertEnabled,
    expiryWarningDays: org.expiryWarningDays,
    updatedAt: org.updatedAt.toISOString(),
  };
}

async function settingsReadRoutes(fastify: FastifyInstance) {
  fastify.get(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("SETTING", "READ")],
      schema: {
        tags: ["Settings"],
        summary: "Read organization branding and POS/GST system settings",
      },
    },
    async (request, reply) => {
      try {
        const auth = request.auth!;
        const org = await fastify.prisma.organization.findUniqueOrThrow({
          where: { id: auth.organizationId },
        });

        return reply.send({
          success: true,
          data: serializeSettings(org),
        });
      } catch (error: any) {
        fastify.adminLogger.error(`GET /admin/settings/read failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while loading settings.",
        });
      }
    }
  );
}

export default settingsReadRoutes;
