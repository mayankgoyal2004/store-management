import { isoDaysAgo, type SeedClient } from "../utils.js";

export async function seedSettings(prisma: SeedClient): Promise<void> {
  await prisma.systemSettings.upsert({
    where: { id: 1 },
    update: {
      businessName: "FreshMart Retail Pvt. Ltd.",
      tagline: "Freshness & Savings Everyday",
      gstin: "04AABCF4512K1Z5",
      phone: "+91 172 4012200",
      email: "support@freshmarterp.in",
      currency: "INR",
      defaultGstRate: 0,
      invoicePrefix: "FM-INV",
      receiptFooter: "Thank you for shopping at FreshMart! Exchange within 7 days with bill.",
      barcodeFormat: "EAN-13",
      printerWidth: "80mm",
      autoPrintReceipt: false,
      lowStockAlertEnabled: true,
      expiryWarningDays: 30,
    },
    create: {
      id: 1,
      businessName: "FreshMart Retail Pvt. Ltd.",
      tagline: "Freshness & Savings Everyday",
      gstin: "04AABCF4512K1Z5",
      phone: "+91 172 4012200",
      email: "support@freshmarterp.in",
      currency: "INR",
      defaultGstRate: 0,
      invoicePrefix: "FM-INV",
      receiptFooter: "Thank you for shopping at FreshMart! Exchange within 7 days with bill.",
      barcodeFormat: "EAN-13",
      printerWidth: "80mm",
      autoPrintReceipt: false,
      lowStockAlertEnabled: true,
      expiryWarningDays: 30,
    },
  });

  const logs = [
    {
      id: "AUD-001",
      timestamp: isoDaysAgo(0, 9),
      actor: "Yashdeep Singh",
      actorId: "EMP-001",
      roleType: "SUPER_ADMIN" as const,
      module: "System",
      action: "INITIALIZE_WORKSPACE",
      details: "Loaded 3 grocery branches, 105 products, and 200 historical sales records.",
      storeId: "STR-CHD",
    },
    {
      id: "AUD-002",
      timestamp: isoDaysAgo(1, 14),
      actor: "Simranjit Kaur",
      actorId: "EMP-003",
      roleType: "STORE_MANAGER" as const,
      module: "Stock Transfer",
      action: "DISPATCH_TRANSFER",
      details: "Dispatched TRF-2026-102 (12 units Brooke Bond Red Label Tea) to Panchkula.",
      storeId: "STR-CHD",
    },
    {
      id: "AUD-003",
      timestamp: isoDaysAgo(2, 16),
      actor: "Priya Bansal",
      actorId: "EMP-007",
      roleType: "ACCOUNTANT" as const,
      module: "Finance",
      action: "RECORD_EXPENSE",
      details: "Recorded monthly commercial electricity bills across all 3 stores.",
      storeId: "STR-CHD",
    },
  ];

  for (const log of logs) {
    await prisma.auditLog.upsert({
      where: { id: log.id },
      update: log,
      create: log,
    });
  }

  console.log("✅ Settings + audit logs seeded");
}
