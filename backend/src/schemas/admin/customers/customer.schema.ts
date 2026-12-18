import { z } from "zod";

export const membershipEnum = z.enum([
  "Regular",
  "Silver",
  "Gold",
  "Platinum",
]);

export const listCustomersQuerySchema = z.object({
  q: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const createCustomerSchema = z
  .object({
    name: z.string().trim().min(1, "Name is required").max(120),
    phone: z.string().trim().min(8, "Phone is required").max(20),
    email: z.string().trim().email().optional().or(z.literal("")),
    address: z.string().trim().max(255).optional().default(""),
    membership: membershipEnum.optional().default("Regular"),
  })
  .strict();

export const collectUdhaarSchema = z
  .object({
    amount: z.coerce.number().positive("Amount must be greater than 0"),
    note: z.string().trim().max(255).optional().default("Udhaar cash/UPI repayment"),
  })
  .strict();

export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>;
export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type CollectUdhaarInput = z.infer<typeof collectUdhaarSchema>;
