import { z } from "zod";

export const brandListQuerySchema = z.object({
  isActive: z.enum(["true", "false"]).optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const createBrandSchema = z
  .object({
    name: z.string().trim().min(2).max(100),
    country: z.string().trim().max(80).optional().nullable(),
  })
  .strict();

export const updateBrandSchema = createBrandSchema.partial().strict();
