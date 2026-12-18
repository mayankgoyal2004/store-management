import { z } from "zod";
import {
  isWithinBcryptByteLimit,
  MAX_BCRYPT_PASSWORD_BYTES,
} from "../../../utils/hashPassword.js";

export const staffListQuerySchema = z.object({
  storeId: z.coerce.number().int().positive().optional(),
  isActive: z.enum(["true", "false"]).optional(),
  hasLogin: z.enum(["true", "false"]).optional(),
  search: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createStaffSchema = z
  .object({
    employeeCode: z.string().trim().min(2).max(40).transform((v) => v.toUpperCase()),
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().transform((v) => v.toLowerCase()).optional().nullable(),
    phone: z.string().trim().min(6).max(30),
    designation: z.string().trim().max(80).optional().nullable(),
    primaryStoreId: z.coerce.number().int().positive().optional().nullable(),
    storeIds: z.array(z.coerce.number().int().positive()).default([]),
    joinedAt: z.string().datetime().optional(),
  })
  .strict();

export const updateStaffSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    email: z.string().trim().email().transform((v) => v.toLowerCase()).optional().nullable(),
    phone: z.string().trim().min(6).max(30).optional(),
    designation: z.string().trim().max(80).optional().nullable(),
    primaryStoreId: z.coerce.number().int().positive().optional().nullable(),
    /** ISO datetime or `YYYY-MM-DD` (normalized in the route). */
    joinedAt: z.string().trim().min(10).max(40).optional().nullable(),
  })
  .strict();

export const activateStaffAccountSchema = z
  .object({
    email: z.string().trim().email().transform((v) => v.toLowerCase()),
    phone: z.string().trim().min(6).max(30).optional(),
    password: z
      .string()
      .min(8)
      .refine(isWithinBcryptByteLimit, {
        message: `Password must not exceed ${MAX_BCRYPT_PASSWORD_BYTES} UTF-8 bytes`,
      }),
    mustChangePassword: z.boolean().default(true),
  })
  .strict();

export const resetAccountPasswordSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, { message: "Temporary password must be at least 8 characters long" })
      .refine(isWithinBcryptByteLimit, {
        message: `Password must not exceed ${MAX_BCRYPT_PASSWORD_BYTES} UTF-8 bytes`,
      }),
    mustChangePassword: z.boolean().default(true),
  })
  .strict();

export const staffPlacementsSchema = z
  .object({
    primaryStoreId: z.coerce.number().int().positive().optional().nullable(),
    storeIds: z.array(z.coerce.number().int().positive()),
  })
  .strict();

export const staffRoleAssignmentsSchema = z
  .object({
    orgRoleIds: z.array(z.coerce.number().int().positive()).optional(),
    storeGrants: z
      .array(
        z.object({
          storeId: z.coerce.number().int().positive(),
          roleId: z.coerce.number().int().positive(),
          isPrimary: z.boolean().default(false),
        })
      )
      .optional(),
  })
  .strict();

export const shiftListQuerySchema = z.object({
  storeId: z.coerce.number().int().positive().optional(),
  employeeId: z.coerce.number().int().positive().optional(),
  businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const createShiftSchema = z
  .object({
    storeId: z.coerce.number().int().positive(),
    employeeId: z.coerce.number().int().positive(),
    shiftTemplateId: z.coerce.number().int().positive().optional().nullable(),
    businessDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
    notes: z.string().trim().max(250).optional().nullable(),
  })
  .strict();

export const updateShiftSchema = z
  .object({
    status: z.enum(["SCHEDULED", "COMPLETED", "ABSENT", "CANCELLED"]).optional(),
    startsAt: z.string().datetime().optional(),
    endsAt: z.string().datetime().optional(),
    notes: z.string().trim().max(250).optional().nullable(),
  })
  .strict();

export const roleIdParamSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const updateRolePermissionsSchema = z
  .object({
    permissionKeys: z.array(z.string().trim().min(1)).max(500),
  })
  .strict();
