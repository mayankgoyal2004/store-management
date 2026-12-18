import { z } from "zod";

export const updateSettingsSchema = z
  .object({
    businessName: z.string().trim().min(2).max(160),
    brandName: z.string().trim().min(1).max(80),
    brandLogoUrl: z
      .string()
      .trim()
      .max(500_000)
      .nullable()
      .optional()
      .transform((v) => (v === "" ? null : v)),
    tagline: z.string().trim().max(200).nullable().optional(),
    gstin: z.string().trim().max(20).nullable().optional(),
    phone: z.string().trim().max(30).nullable().optional(),
    email: z
      .union([z.string().trim().email().max(160), z.literal(""), z.null()])
      .optional()
      .transform((v) => (v === "" || v == null ? null : v)),
    currency: z.literal("INR").default("INR"),
    timezone: z.string().trim().min(3).max(64).default("Asia/Kolkata"),
    defaultGstRate: z.union([z.literal(0), z.literal(5), z.literal(12), z.literal(18)]),
    invoicePrefix: z.string().trim().min(1).max(32),
    nextInvoiceNumber: z.number().int().min(1).max(9_999_999).optional(),
    receiptHeader: z.string().trim().max(300).nullable().optional(),
    receiptFooter: z.string().trim().max(500).nullable().optional(),
    barcodeFormat: z.enum(["EAN-13", "CODE-128"]),
    barcodePrefix: z.string().trim().max(16).nullable().optional(),
    printerWidth: z.enum(["58mm", "80mm"]),
    printCopies: z.number().int().min(1).max(5).optional(),
    autoPrintReceipt: z.boolean().optional(),
    lowStockAlertEnabled: z.boolean().optional(),
    expiryAlertEnabled: z.boolean().optional(),
    expiryWarningDays: z.number().int().min(1).max(365).optional(),
  })
  .strict();

export type UpdateSettingsInput = z.infer<typeof updateSettingsSchema>;
