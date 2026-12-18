import { z } from "zod";

export const storeListQuerySchema = z.object({
  search: z.string().trim().optional(),
  city: z.string().trim().optional(),
  isActive: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const storeIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export function parseStoreIdParam(raw: unknown): number | null {
  const parsed = z.coerce.number().int().positive().safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export const createStoreSchema = z
  .object({
    code: z.string().trim().min(2).max(32).transform((v) => v.toUpperCase()),
    name: z.string().trim().min(2).max(120),
    city: z.string().trim().min(2).max(80),
    address: z.string().trim().min(5).max(300),
    phone: z.string().trim().min(6).max(30),
    email: z.string().trim().email().optional().nullable(),
    gstin: z.string().trim().max(20).optional().nullable(),
    timezone: z.string().trim().max(64).optional().nullable(),
    businessDayCutoffMinute: z.number().int().min(0).max(1439).optional().nullable(),
    is24x7: z.boolean().default(true),
    groceryEnabled: z.boolean().default(true),
    cafeEnabled: z.boolean().default(false),
    openedAt: z.string().datetime().optional().nullable(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.groceryEnabled === false && data.cafeEnabled === false) {
      ctx.addIssue({
        code: "custom",
        message: "Enable at least one module: grocery or cafe",
        path: ["groceryEnabled"],
      });
    }
  });

export const updateStoreSchema = createStoreSchema.partial().strict();
