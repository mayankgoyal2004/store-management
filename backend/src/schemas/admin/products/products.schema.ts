import { z } from "zod";

export const productListQuerySchema = z.object({
  storeId: z.coerce.number().int().positive().optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  brandId: z.coerce.number().int().positive().optional(),
  catalogKind: z.enum(["GROCERY", "CAFE", "ALL"]).default("ALL"),
  isActive: z.enum(["true", "false"]).optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const productBodyBase = {
  categoryId: z.coerce.number().int().positive(),
  brandId: z.coerce.number().int().positive(),
  sku: z
    .string()
    .trim()
    .max(60)
    .optional()
    .nullable()
    .refine((v) => !v || v.length >= 2, "SKU must be at least 2 characters when provided")
    .transform((v) => (v && v.length > 0 ? v.toUpperCase() : null)),
  barcode: z
    .string()
    .trim()
    .max(64)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  hsnCode: z
    .string()
    .trim()
    .max(16)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  name: z.string().trim().min(2).max(160),
  variant: z.string().trim().max(80).optional().nullable(),
  catalogKind: z.enum(["GROCERY", "CAFE"]).default("GROCERY"),
  unitQuantity: z.coerce
    .number()
    .positive()
    .max(1_000_000)
    .optional()
    .nullable()
    .transform((v) => (v == null ? null : v)),
  isVeg: z.boolean().default(true),
  baseUnit: z.enum(["PCS", "KG", "G", "L", "ML", "PACK", "BOX", "DOZEN"]).default("PCS"),
  isWeightBased: z.boolean().default(false),
  trackBatches: z.boolean().default(false),
  requiresExpiry: z.boolean().default(false),
  purchasePrice: z.coerce
    .number()
    .nonnegative()
    .optional()
    .nullable()
    .transform((v) => (v == null ? 0 : v)),
  sellingPrice: z.coerce.number().nonnegative(),
  mrp: z.coerce.number().nonnegative().optional().nullable(),
  taxRate: z.coerce
    .number()
    .nonnegative()
    .max(100)
    .optional()
    .nullable()
    .transform((v) => (v == null ? 0 : v)),
  minStockLevel: z.coerce
    .number()
    .nonnegative()
    .optional()
    .nullable()
    .transform((v) => (v == null ? 0 : v)),
  imageUrl: z.string().trim().url().optional().nullable(),
};

const optionalIsoDate = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .optional()
  .nullable()
  .transform((v) => (v && v.length > 0 ? v : null));

/** Outlet stock / price extras used by create + bulk import. */
const storeStockExtras = {
  sellingPriceOverride: z.coerce.number().nonnegative().optional().nullable(),
  openingQty: z.coerce.number().nonnegative().optional().nullable(),
  batchNumber: z
    .string()
    .trim()
    .max(80)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  expiryDate: optionalIsoDate,
};

export const createProductSchema = z
  .object({
    ...productBodyBase,
    /** Outlet that receives the StoreProduct availability link. */
    storeId: z.coerce.number().int().positive(),
    ...storeStockExtras,
  })
  .strict()
  .refine((data) => !(data.requiresExpiry && !data.trackBatches), {
    message: "requiresExpiry cannot be enabled without trackBatches",
    path: ["requiresExpiry"],
  });

/** Catalog + optional outlet stock/price — outlet comes from payload.storeId. */
export const productImportItemSchema = z
  .object({
    ...productBodyBase,
    ...storeStockExtras,
  })
  .strict()
  .refine((data) => !(data.requiresExpiry && !data.trackBatches), {
    message: "requiresExpiry cannot be enabled without trackBatches",
    path: ["requiresExpiry"],
  });

export const updateProductSchema = z
  .object({
    categoryId: z.coerce.number().int().positive().optional(),
    brandId: z.coerce.number().int().positive().optional(),
    sku: z.string().trim().min(2).max(60).transform((v) => v.toUpperCase()).optional(),
    barcode: z
      .string()
      .trim()
      .max(64)
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v : null)),
    hsnCode: z
      .string()
      .trim()
      .max(16)
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v : null)),
    name: z.string().trim().min(2).max(160).optional(),
    variant: z.string().trim().max(80).optional().nullable(),
    catalogKind: z.enum(["GROCERY", "CAFE"]).optional(),
    unitQuantity: z.number().positive().max(1_000_000).optional().nullable(),
    isVeg: z.boolean().optional(),
    baseUnit: z.enum(["PCS", "KG", "G", "L", "ML", "PACK", "BOX", "DOZEN"]).optional(),
    isWeightBased: z.boolean().optional(),
    trackBatches: z.boolean().optional(),
    requiresExpiry: z.boolean().optional(),
    purchasePrice: z.number().nonnegative().optional(),
    sellingPrice: z.number().nonnegative().optional(),
    mrp: z.number().nonnegative().optional().nullable(),
    taxRate: z.number().nonnegative().max(100).optional(),
    minStockLevel: z.number().nonnegative().optional(),
    imageUrl: z.string().trim().url().optional().nullable(),
  })
  .strict();

export const bulkArchiveProductsSchema = z
  .object({
    ids: z.array(z.coerce.number().int().positive()).min(1).max(100),
  })
  .strict();

/** Same payload shape as bulk archive — permanent delete of unused catalog SKUs. */
export const bulkDeleteProductsSchema = bulkArchiveProductsSchema;

export const bulkImportProductsSchema = z
  .object({
    storeId: z.coerce.number().int().positive(),
    items: z.array(productImportItemSchema).min(1).max(100),
  })
  .strict();
