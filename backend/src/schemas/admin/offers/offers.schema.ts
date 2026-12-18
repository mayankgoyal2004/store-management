import { z } from "zod";

const dateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format");

const optionalPositiveIdSchema = z
  .union([z.coerce.number().int().positive(), z.null()])
  .optional();

export const offerListQuerySchema = z.object({
  search: z.string().trim().optional(),
  type: z.enum(["PERCENTAGE", "FIXED", "BOGO"]).optional(),
  scope: z.enum(["ALL", "CATEGORY", "PRODUCT"]).optional(),
  storeId: z.coerce.number().int().positive().optional(),
  isActive: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const offerEditableFields = {
  code: z
    .string()
    .trim()
    .min(2)
    .max(40)
    .transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2).max(120),
  type: z.enum(["PERCENTAGE", "FIXED", "BOGO"]),
  value: z.coerce.number().min(0).max(1000000),
  scope: z.enum(["ALL", "CATEGORY", "PRODUCT"]),
  categoryId: optionalPositiveIdSchema,
  productId: optionalPositiveIdSchema,
  storeId: optionalPositiveIdSchema,
  minOrderAmount: z.coerce.number().min(0).max(10000000),
  startDate: dateOnlySchema,
  endDate: dateOnlySchema,
  isActive: z.boolean(),
};

export const createOfferSchema = z
  .object({
    ...offerEditableFields,
    value: offerEditableFields.value.default(0),
    scope: offerEditableFields.scope.default("ALL"),
    minOrderAmount: offerEditableFields.minOrderAmount.default(0),
    isActive: offerEditableFields.isActive.default(true),
  })
  .strict();

export const updateOfferSchema = z.object(offerEditableFields).partial().strict();
