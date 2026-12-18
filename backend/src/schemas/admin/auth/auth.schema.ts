import { z } from "zod";
import {
  isWithinBcryptByteLimit,
  MAX_BCRYPT_PASSWORD_BYTES,
} from "../../../utils/hashPassword.js";

const passwordByteRefine = {
  check: isWithinBcryptByteLimit,
  message: `Password must not exceed ${MAX_BCRYPT_PASSWORD_BYTES} UTF-8 bytes`,
};

export const loginSchema = z
  .object({
    email: z.string().trim().email({ message: "Invalid email address" }),
    password: z
      .string()
      .min(6, { message: "Password must be at least 6 characters long" })
      .refine(passwordByteRefine.check, { message: passwordByteRefine.message }),
  })
  .strict();

export const changePasswordSchema = z
  .object({
    currentPassword: z
      .string()
      .min(6)
      .refine(passwordByteRefine.check, { message: passwordByteRefine.message }),
    newPassword: z
      .string()
      .min(8, { message: "New password must be at least 8 characters long" })
      .refine(passwordByteRefine.check, { message: passwordByteRefine.message }),
  })
  .strict()
  .refine((data) => data.currentPassword !== data.newPassword, {
    message: "New password must differ from current password",
    path: ["newPassword"],
  });

export default loginSchema;
