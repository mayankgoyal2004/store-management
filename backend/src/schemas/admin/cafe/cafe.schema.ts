import { z } from "zod";

export const salesChannelSchema = z.enum(["COUNTER", "SWIGGY", "ZOMATO"]);
export const cafeServiceModeSchema = z.enum(["DINE_IN", "TAKEAWAY", "DELIVERY"]);

export const cafeStoreIdParamSchema = z.object({
  storeId: z.coerce.number().int().positive(),
});

export const cafeMenuCategoryListQuerySchema = z.object({
  storeId: z.coerce.number().int().positive(),
  includeArchived: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export const createCafeMenuCategorySchema = z
  .object({
    storeId: z.coerce.number().int().positive(),
    name: z.string().trim().min(2).max(80),
    sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  })
  .strict();

export const updateCafeMenuCategorySchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const cafeMenuItemListQuerySchema = z.object({
  storeId: z.coerce.number().int().positive(),
  menuCategoryId: z.coerce.number().int().positive().optional(),
  channel: salesChannelSchema.optional(),
  serviceMode: cafeServiceModeSchema.optional(),
  includeArchived: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  availableOnly: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
});

export const cafeMenuItemPriceInputSchema = z
  .object({
    channel: salesChannelSchema,
    serviceMode: cafeServiceModeSchema,
    unitPrice: z.coerce.number().min(0).max(1000000),
    packagingCharge: z.coerce.number().min(0).max(100000).default(0),
    isActive: z.boolean().default(true),
  })
  .strict();

export const cafeMenuVariantInputSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    priceDelta: z.coerce.number().min(-100000).max(100000).default(0),
    sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
    isDefault: z.boolean().default(false),
    isActive: z.boolean().default(true),
  })
  .strict();

export const cafeMenuAddonInputSchema = z
  .object({
    name: z.string().trim().min(1).max(60),
    priceDelta: z.coerce.number().min(0).max(100000).default(0),
    maxQuantity: z.coerce.number().int().min(1).max(20).default(1),
    sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
    isActive: z.boolean().default(true),
  })
  .strict();

export const createCafeMenuItemSchema = z
  .object({
    storeId: z.coerce.number().int().positive(),
    menuCategoryId: z.coerce.number().int().positive(),
    productId: z.coerce.number().int().positive(),
    displayName: z.string().trim().min(2).max(120),
    description: z.string().trim().max(1000).optional().nullable(),
    sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
    isAvailable: z.boolean().default(true),
    isVeg: z.boolean().optional(),
    prices: z.array(cafeMenuItemPriceInputSchema).min(1).max(12),
    variants: z.array(cafeMenuVariantInputSchema).max(20).default([]),
    addons: z.array(cafeMenuAddonInputSchema).max(30).default([]),
  })
  .strict();

export const updateCafeMenuItemSchema = z
  .object({
    menuCategoryId: z.coerce.number().int().positive().optional(),
    displayName: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(1000).optional().nullable(),
    sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
    isAvailable: z.boolean().optional(),
    isVeg: z.boolean().optional(),
    prices: z.array(cafeMenuItemPriceInputSchema).min(1).max(12).optional(),
    variants: z.array(cafeMenuVariantInputSchema).max(20).optional(),
    addons: z.array(cafeMenuAddonInputSchema).max(30).optional(),
  })
  .strict();

export const cafeBoardQuerySchema = z.object({
  storeId: z.coerce.number().int().positive(),
  channel: salesChannelSchema.default("COUNTER"),
  serviceMode: cafeServiceModeSchema.default("TAKEAWAY"),
});

export const createCafeSaleSchema = z
  .object({
    storeId: z.coerce.number().int().positive(),
    registerSessionId: z.coerce.number().int().positive(),
    channel: salesChannelSchema.default("COUNTER"),
    serviceMode: cafeServiceModeSchema,
    customerId: z.coerce.number().int().positive().optional().nullable(),
    couponCode: z
      .string()
      .trim()
      .max(40)
      .transform((v) => v.toUpperCase())
      .optional()
      .nullable(),
    invoiceDiscount: z.coerce.number().min(0).max(1000000).default(0),
    externalOrderId: z.string().trim().max(120).optional().nullable(),
    externalChannelRef: z.string().trim().max(120).optional().nullable(),
    items: z
      .array(
        z.object({
          menuItemId: z.coerce.number().int().positive(),
          quantity: z.coerce.number().positive().max(999),
          discountAmount: z.coerce.number().min(0).default(0),
          variantId: z.coerce.number().int().positive().optional().nullable(),
          addons: z
            .array(
              z.object({
                addonId: z.coerce.number().int().positive(),
                quantity: z.coerce.number().int().min(1).max(20).default(1),
              })
            )
            .max(20)
            .default([]),
        })
      )
      .min(1)
      .max(100),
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
  .strict()
  .superRefine((data, ctx) => {
    if (data.channel === "COUNTER" && data.serviceMode === "DELIVERY") {
      ctx.addIssue({
        code: "custom",
        message: "Counter cafe billing supports DINE_IN or TAKEAWAY only",
        path: ["serviceMode"],
      });
    }
    if (
      (data.channel === "SWIGGY" || data.channel === "ZOMATO") &&
      data.serviceMode !== "DELIVERY"
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Marketplace channels require DELIVERY service mode",
        path: ["serviceMode"],
      });
    }
  });
