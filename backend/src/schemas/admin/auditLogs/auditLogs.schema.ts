import { z } from "zod";

const dateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format");

export const auditLogListQuerySchema = z.object({
  search: z.string().trim().optional(),
  resource: z.string().trim().optional(),
  action: z.string().trim().optional(),
  storeId: z.coerce.number().int().positive().optional(),
  startDate: dateOnlySchema.optional(),
  endDate: dateOnlySchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
