import bcrypt from "bcryptjs";

export const MAX_BCRYPT_PASSWORD_BYTES = 72;

export function isWithinBcryptByteLimit(password: string): boolean {
  return Buffer.byteLength(password, "utf8") <= MAX_BCRYPT_PASSWORD_BYTES;
}

const hashPassword = async (password: string): Promise<string> => {
  if (!isWithinBcryptByteLimit(password)) {
    throw new Error(`Password must not exceed ${MAX_BCRYPT_PASSWORD_BYTES} UTF-8 bytes`);
  }
  return bcrypt.hash(password, 10);
};

const comparePassword = async (
  plain: string,
  hashed: string
): Promise<boolean> => {
  if (!isWithinBcryptByteLimit(plain)) {
    return false;
  }
  return bcrypt.compare(plain, hashed);
};

export default { hashPassword, comparePassword, isWithinBcryptByteLimit, MAX_BCRYPT_PASSWORD_BYTES };
