import { z } from "zod";

export const customerListQuerySchema = z.object({
  search: z.string().trim().optional(),
  isActive: z.enum(["true", "false"]).optional(),
  /** Default: newest first so freshly created customers land on page 1. */
  sortBy: z.enum(["newest", "name", "code"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const createCustomerSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(6).max(30),
    email: z.string().trim().email().optional().nullable(),
    address: z.string().trim().max(300).optional().nullable(),
  })
  .strict();

export const updateCustomerSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().min(6).max(30).optional(),
    email: z.string().trim().email().optional().nullable(),
    address: z.string().trim().max(300).optional().nullable(),
  })
  .strict();
