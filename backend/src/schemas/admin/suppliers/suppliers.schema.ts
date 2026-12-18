import { z } from "zod";

export const supplierListQuerySchema = z.object({
  isActive: z.enum(["true", "false"]).optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const createSupplierSchema = z
  .object({
    code: z.string().trim().min(2).max(40).transform((v) => v.toUpperCase()),
    name: z.string().trim().min(2).max(140),
    contactPerson: z.string().trim().max(120).optional().nullable(),
    phone: z.string().trim().min(6).max(30),
    email: z.string().trim().email().optional().nullable(),
    address: z.string().trim().max(300).optional().nullable(),
    gstin: z.string().trim().max(20).optional().nullable(),
    paymentTerms: z.string().trim().max(120).optional().nullable(),
  })
  .strict();

export const updateSupplierSchema = createSupplierSchema.partial().strict();
