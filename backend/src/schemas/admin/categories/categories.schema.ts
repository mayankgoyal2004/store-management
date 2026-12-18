import { z } from "zod";

export const categoryListQuerySchema = z.object({
  isActive: z.enum(["true", "false"]).optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const createCategorySchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    slug: z
      .string()
      .trim()
      .min(2)
      .max(100)
      .transform((v) => v.toLowerCase().replace(/[^a-z0-9-]+/g, "-")),
    defaultGstRate: z.number().min(0).max(100).default(0),
    description: z.string().trim().max(300).optional().nullable(),
  })
  .strict();

export const updateCategorySchema = createCategorySchema.partial().strict();
