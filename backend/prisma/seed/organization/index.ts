import { PrismaClient } from "../../../generated/prisma/client.js";

export async function seedOrganization(prisma: PrismaClient) {
  const code = (process.env.BOOTSTRAP_ORG_CODE || "FRESHMART").trim().toUpperCase();
  const name = (process.env.BOOTSTRAP_ORG_NAME || "FreshMart Retail").trim();

  const organization = await prisma.organization.upsert({
    where: { code },
    // Preserve customized org name/branding/settings on existing production databases.
    update: {},
    create: {
      code,
      name,
      brandName: name,
      tagline: "Multi-Store Grocery ERP & POS",
      currency: "INR",
      timezone: "Asia/Kolkata",
      businessDayCutoffMinute: null,
      defaultGstRate: 0,
      invoicePrefix: "FM-INV",
      nextInvoiceNumber: 1,
      receiptHeader: name,
      receiptFooter: "Thank you for shopping at FreshMart! Exchange within 7 days with bill.",
      barcodeFormat: "EAN-13",
      barcodePrefix: "890",
      printerWidth: "80mm",
      printCopies: 1,
      autoPrintReceipt: false,
      lowStockAlertEnabled: true,
      expiryAlertEnabled: true,
      expiryWarningDays: 30,
    },
  });

  console.log(`✅ Organization ensured: ${organization.code} (id=${organization.id})`);
  return organization;
}
