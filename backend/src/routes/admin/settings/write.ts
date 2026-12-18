import type { FastifyInstance } from "fastify";
import { updateSettingsSchema } from "../../../schemas/admin/settings/settings.schema.js";
import { recordAudit } from "../../../utils/audit.js";
import { serializeSettings } from "./read.js";

async function settingsWriteRoutes(fastify: FastifyInstance) {
  fastify.patch(
    "/",
    {
      preHandler: [fastify.verifySession, fastify.authorizeAction("SETTING", "UPDATE")],
      schema: {
        tags: ["Settings"],
        summary: "Update organization branding and POS/GST system settings",
      },
    },
    async (request, reply) => {
      try {
        const parsed = updateSettingsSchema.safeParse(request.body);
        if (!parsed.success) {
          return reply.status(400).send({
            success: false,
            message: "Invalid settings payload",
            errors: parsed.error.flatten().fieldErrors,
          });
        }

        const auth = request.auth!;
        const input = parsed.data;

        const updated = await fastify.prisma.$transaction(async (tx) => {
          const org = await tx.organization.update({
            where: { id: auth.organizationId },
            data: {
              name: input.businessName,
              brandName: input.brandName,
              brandLogoUrl: input.brandLogoUrl ?? null,
              tagline: input.tagline ?? null,
              gstin: input.gstin ?? null,
              phone: input.phone ?? null,
              email: input.email ?? null,
              currency: "INR",
              timezone: input.timezone,
              defaultGstRate: input.defaultGstRate,
              invoicePrefix: input.invoicePrefix,
              nextInvoiceNumber: input.nextInvoiceNumber ?? 1,
              receiptHeader: input.receiptHeader ?? null,
              receiptFooter: input.receiptFooter ?? null,
              barcodeFormat: input.barcodeFormat,
              barcodePrefix: input.barcodePrefix ?? null,
              printerWidth: input.printerWidth,
              printCopies: input.printCopies ?? 1,
              autoPrintReceipt: input.autoPrintReceipt ?? false,
              lowStockAlertEnabled: input.lowStockAlertEnabled ?? true,
              expiryAlertEnabled: input.expiryAlertEnabled ?? true,
              expiryWarningDays: input.expiryWarningDays ?? 30,
            },
          });

          await recordAudit(tx, request, {
            resource: "SETTING",
            action: "UPDATE",
            entityType: "Organization",
            entityId: org.id,
            summary: `Updated system settings (${input.brandName})`,
            changes: {
              businessName: input.businessName,
              brandName: input.brandName,
              currency: "INR",
              gstin: input.gstin ?? null,
              invoicePrefix: input.invoicePrefix,
              defaultGstRate: input.defaultGstRate,
              barcodeFormat: input.barcodeFormat,
              printerWidth: input.printerWidth,
              brandLogoChanged: Boolean(input.brandLogoUrl),
            },
          });

          return org;
        });

        return reply.send({
          success: true,
          message: "Settings saved",
          data: serializeSettings(updated),
        });
      } catch (error: any) {
        fastify.adminLogger.error(`PATCH /admin/settings/update failed: ${error?.message}`, {
          requestId: request.id,
        });
        return reply.status(500).send({
          success: false,
          message: "Server error while saving settings.",
        });
      }
    }
  );
}

export default settingsWriteRoutes;
