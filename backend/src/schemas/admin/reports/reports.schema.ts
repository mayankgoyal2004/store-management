import { z } from "zod";

export const dashboardReportQuerySchema = z.object({
  storeId: z.coerce.number().int().positive().optional(),
  rangeDays: z.coerce
    .number()
    .int()
    .refine((v) => v === 7 || v === 14 || v === 30 || v === 90, {
      message: "rangeDays must be 7, 14, 30, or 90",
    })
    .default(30),
});
