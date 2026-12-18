import { z } from "zod";

export const createRegisterSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2)
      .max(20)
      .transform((v) => v.toUpperCase()),
    name: z.string().trim().min(2).max(80),
    registerKind: z.enum(["GROCERY", "CAFE"]).default("GROCERY"),
  })
  .strict();

export const updateRegisterSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const registerAssignmentsSchema = z
  .object({
    assignments: z
      .array(
        z.object({
          adminId: z.coerce.number().int().positive(),
          isPrimary: z.boolean().default(false),
        })
      )
      .max(50),
  })
  .strict();

export const openSessionSchema = z
  .object({
    registerId: z.coerce.number().int().positive(),
    openingFloat: z.coerce.number().min(0).max(10000000),
  })
  .strict();

export const closeSessionSchema = z
  .object({
    actualClosingCash: z.coerce.number().min(0).max(10000000),
    closeNotes: z.string().trim().max(500).optional().nullable(),
    forceClose: z.boolean().default(false),
  })
  .strict();

export const cashEventSchema = z
  .object({
    eventType: z.enum(["PAID_IN", "PAID_OUT", "SAFE_DROP"]),
    amount: z.coerce.number().positive().max(10000000),
    reason: z.string().trim().min(2).max(300),
  })
  .strict();

export const validateCouponSchema = z
  .object({
    couponCode: z
      .string()
      .trim()
      .min(1)
      .max(40)
      .transform((v) => v.toUpperCase()),
    items: z
      .array(
        z.object({
          productId: z.coerce.number().int().positive(),
          quantity: z.coerce.number().positive(),
        })
      )
      .min(1),
  })
  .strict();

export const createSaleSchema = z
  .object({
    registerSessionId: z.coerce.number().int().positive(),
    customerId: z.coerce.number().int().positive().optional().nullable(),
    couponCode: z
      .string()
      .trim()
      .max(40)
      .transform((v) => v.toUpperCase())
      .optional()
      .nullable(),
    invoiceDiscount: z.coerce.number().min(0).max(1000000).default(0),
    items: z
      .array(
        z.object({
          productId: z.coerce.number().int().positive(),
          quantity: z.coerce.number().positive(),
          discountAmount: z.coerce.number().min(0).default(0),
        })
      )
      .min(1)
      .max(200),
    payments: z
      .array(
        z.object({
          method: z.enum(["CASH", "UPI", "CARD"]),
          amount: z.coerce.number().positive(),
          referenceNo: z.string().trim().max(80).optional().nullable(),
        })
      )
      .min(1)
      .max(5),
  })
  .strict();

export const posSaleListQuerySchema = z.object({
  storeId: z.coerce.number().int().positive().optional(),
  registerId: z.coerce.number().int().positive().optional(),
  registerSessionId: z.coerce.number().int().positive().optional(),
  /** GROCERY = retail POS (no cafe service mode); CAFE = counter/marketplace cafe bills */
  module: z.enum(["ALL", "GROCERY", "CAFE"]).default("ALL"),
  status: z.enum(["ALL", "COMPLETED", "PARTIAL_RETURN", "RETURNED"]).default("ALL"),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const createReturnSchema = z
  .object({
    registerSessionId: z.coerce.number().int().positive(),
    originalSaleId: z.coerce.number().int().positive(),
    reason: z.string().trim().min(2).max(300),
    items: z
      .array(
        z.object({
          originalSaleItemId: z.coerce.number().int().positive(),
          quantity: z.coerce.number().positive(),
          disposition: z.enum(["RESTOCKABLE", "DAMAGED_DISPOSE", "EXPIRED_DISPOSE"]).default("RESTOCKABLE"),
        })
      )
      .min(1)
      .max(100),
    refundMethod: z.enum(["CASH", "UPI", "CARD"]).optional(),
    referenceNo: z.string().trim().max(80).optional().nullable(),
  })
  .strict();

export const posReturnListQuerySchema = z.object({
  storeId: z.coerce.number().int().positive().optional(),
  originalSaleId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const posSessionListQuerySchema = z.object({
  storeId: z.coerce.number().int().positive().optional(),
  registerId: z.coerce.number().int().positive().optional(),
  registerKind: z.enum(["GROCERY", "CAFE"]).optional(),
  status: z.enum(["ALL", "OPEN", "CLOSED", "FORCE_CLOSED"]).default("ALL"),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
