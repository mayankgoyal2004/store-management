import { z } from "zod";
import { FastifyRequest } from "fastify";

const isoDateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format");

const positiveQtyInputSchema = z
  .union([
    z.number().positive().finite(),
    z
      .string()
      .trim()
      .regex(/^\d+(?:\.\d{1,3})?$/, "Quantity must be a positive number with up to 3 decimals"),
  ])
  .refine((v) => Number(v) > 0, "Quantity must be greater than zero");

const unitCostInputSchema = z
  .union([
    z.number().nonnegative().finite(),
    z
      .string()
      .trim()
      .regex(/^\d+(?:\.\d{1,4})?$/, "Unit cost must be a non-negative number with up to 4 decimals"),
  ])
  .refine((v) => Number(v) >= 0, "Unit cost must be non-negative");

export function extractIdempotencyKey(request: FastifyRequest): string | null {
  const raw = request.headers["idempotency-key"];
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (trimmed.length === 0 || trimmed.length > 128) return null;
  return trimmed;
}

export const balancesListQuerySchema = z.object({
  storeId: z.coerce.number().int().positive().optional(),
  productId: z.coerce.number().int().positive().optional(),
  stockStatus: z.enum(["ALL", "IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK"]).default("ALL"),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const batchesListQuerySchema = z.object({
  storeId: z.coerce.number().int().positive().optional(),
  productId: z.coerce.number().int().positive().optional(),
  status: z.enum(["ACTIVE", "QUARANTINED", "DEPLETED"]).optional(),
  expiryStatus: z.enum(["ALL", "EXPIRED", "EXPIRING_SOON", "HEALTHY"]).default("ALL"),
  expiryWindowDays: z.coerce.number().int().min(1).max(365).default(30),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const ledgerListQuerySchema = z.object({
  storeId: z.coerce.number().int().positive().optional(),
  productId: z.coerce.number().int().positive().optional(),
  batchId: z.coerce.number().int().positive().optional(),
  movementType: z
    .enum([
      "OPENING",
      "STOCK_IN",
      "PURCHASE_GRN",
      "TRANSFER_IN",
      "RETURN_IN",
      "STOCK_OUT",
      "SALE",
      "TRANSFER_OUT",
      "RETURN_OUT",
      "DAMAGED",
      "EXPIRED",
      "MISSING",
      "ADJUSTMENT",
    ])
    .optional(),
  businessDateFrom: isoDateOnlySchema.optional(),
  businessDateTo: isoDateOnlySchema.optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const ledgerExportQuerySchema = ledgerListQuerySchema.omit({ page: true, limit: true }).extend({
  format: z.enum(["csv", "json"]).default("csv"),
});

export const postOpeningStockSchema = z
  .object({
    reason: z.string().trim().min(2).max(240).default("Opening stock posting"),
    referenceNo: z.string().trim().min(1).max(80).optional().nullable(),
    lines: z
      .array(
        z
          .object({
            productId: z.coerce.number().int().positive(),
            quantity: positiveQtyInputSchema,
            unitCost: unitCostInputSchema.optional().nullable(),
            batchNumber: z.string().trim().min(1).max(80).optional().nullable(),
            mfgDate: isoDateOnlySchema.optional().nullable(),
            expiryDate: isoDateOnlySchema.optional().nullable(),
            bestBeforeDate: isoDateOnlySchema.optional().nullable(),
          })
          .strict()
      )
      .min(1)
      .max(200),
  })
  .strict();

export const postStockMovementsSchema = z
  .object({
    reason: z.string().trim().min(2).max(240),
    referenceNo: z.string().trim().min(1).max(80).optional().nullable(),
    lines: z
      .array(
        z
          .object({
            productId: z.coerce.number().int().positive(),
            movementType: z.enum([
              "STOCK_IN",
              "STOCK_OUT",
              "ADJUSTMENT",
              "DAMAGED",
              "EXPIRED",
              "MISSING",
            ]),
            quantity: positiveQtyInputSchema,
            direction: z.enum(["IN", "OUT"]).optional(),
            unitCost: unitCostInputSchema.optional().nullable(),
            batchId: z.coerce.number().int().positive().optional().nullable(),
            batchNumber: z.string().trim().min(1).max(80).optional().nullable(),
            mfgDate: isoDateOnlySchema.optional().nullable(),
            expiryDate: isoDateOnlySchema.optional().nullable(),
            bestBeforeDate: isoDateOnlySchema.optional().nullable(),
            reason: z.string().trim().min(2).max(240).optional(),
          })
          .strict()
      )
      .min(1)
      .max(200),
  })
  .strict();

export const updateBatchStatusSchema = z
  .object({
    status: z.enum(["ACTIVE", "QUARANTINED"]),
    quarantineReason: z.string().trim().min(2).max(240).optional().nullable(),
  })
  .strict()
  .refine(
    (data) => data.status !== "QUARANTINED" || Boolean(data.quarantineReason?.trim()),
    {
      message: "quarantineReason is required when quarantining a batch",
      path: ["quarantineReason"],
    }
  );
