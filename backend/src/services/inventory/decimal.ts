import { ProductUnit } from "../../../generated/prisma/client.js";

export const QTY_SCALE = 3;
export const COST_SCALE = 4;
export const MONEY_SCALE = 2;

const TEN = 10n;
const QTY_FACTOR = TEN ** BigInt(QTY_SCALE); // 1000n

export const DISCRETE_UNITS = new Set<ProductUnit>([
  "PCS",
  "PACK",
  "BOX",
  "DOZEN",
]);

/**
 * Parse a decimal number or string into a scaled BigInt (e.g., 1.250 with scale 3 -> 1250n).
 * Throws if input is non-numeric or exceeds `scale` fractional digits.
 */
export function parseScaledDecimal(
  value: string | number,
  scale: number,
  fieldName = "value"
): bigint {
  const raw = typeof value === "number" ? value.toString() : value.trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(raw)) {
    throw new Error(`Invalid decimal format for ${fieldName}: ${raw}`);
  }
  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const [intPart, fracPart = ""] = unsigned.split(".");
  if (fracPart.length > scale) {
    throw new Error(`${fieldName} supports at most ${scale} decimal places`);
  }
  const paddedFrac = fracPart.padEnd(scale, "0");
  const scaled = BigInt(intPart + paddedFrac);
  return negative ? -scaled : scaled;
}

/**
 * Format a scaled BigInt back into a fixed-scale decimal string suitable for Prisma Decimal columns.
 */
export function formatScaledDecimal(value: bigint, scale: number): string {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const digits = abs.toString().padStart(scale + 1, "0");
  const intPart = digits.slice(0, digits.length - scale);
  const fracPart = digits.slice(digits.length - scale);
  return `${negative ? "-" : ""}${intPart}.${fracPart}`;
}

/**
 * Convert a Prisma Decimal (or string/number) with `scale` into a BigInt.
 */
export function prismaDecimalToScaled(
  val: { toString(): string } | string | number | null | undefined,
  scale: number
): bigint {
  if (val === null || val === undefined) return 0n;
  return parseScaledDecimal(val.toString(), scale);
}

/**
 * Exact non-negative half-up integer division: ROUND_HALF_UP(numerator / denominator).
 */
export function roundHalfUpDiv(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) {
    throw new Error("Denominator must be positive");
  }
  if (numerator < 0n) {
    throw new Error("Numerator must be non-negative");
  }
  if (numerator === 0n) return 0n;
  const quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder * 2n >= denominator) {
    return quotient + 1n;
  }
  return quotient;
}

/**
 * Compute blended 4-decimal unit cost from remaining units + incoming units.
 * Returns cost scaled by 1e4 (COST_SCALE).
 */
export function blendWeightedCost4(
  remainingQtyMilli: bigint,
  remainingCost4: bigint,
  incomingQtyMilli: bigint,
  incomingCost4: bigint
): bigint {
  const totalQty = remainingQtyMilli + incomingQtyMilli;
  if (totalQty <= 0n) return 0n;
  if (remainingQtyMilli <= 0n) return incomingCost4;
  const totalValue = remainingQtyMilli * remainingCost4 + incomingQtyMilli * incomingCost4;
  return roundHalfUpDiv(totalValue, totalQty);
}

/**
 * Compute total currency value (2 decimals) from qty (3 decimals) and unit cost (4 decimals).
 */
export function computeValueMoney2(qtyMilli: bigint, unitCost4: bigint): string {
  // qtyMilli * unitCost4 is scaled by 1e7 -> divide by 1e5 with half-up rounding to get paise (1e2)
  const scaledPaise = roundHalfUpDiv(qtyMilli * unitCost4, 100000n);
  return formatScaledDecimal(scaledPaise, MONEY_SCALE);
}

export function isDiscreteProduct(product: {
  baseUnit: ProductUnit;
  isWeightBased: boolean;
}): boolean {
  return !product.isWeightBased && DISCRETE_UNITS.has(product.baseUnit);
}

export function validateProductQuantityScale(
  rawQty: number | string,
  product: { baseUnit: ProductUnit; isWeightBased: boolean; sku: string }
): { ok: true; scaled: bigint } | { ok: false; message: string } {
  let scaled: bigint;
  try {
    scaled = parseScaledDecimal(rawQty, QTY_SCALE, "quantity");
  } catch (err: any) {
    return { ok: false, message: err?.message || "Invalid quantity precision" };
  }
  if (scaled <= 0n) {
    return { ok: false, message: `Quantity for ${product.sku} must be greater than zero` };
  }
  if (isDiscreteProduct(product) && scaled % QTY_FACTOR !== 0n) {
    return {
      ok: false,
      message: `Quantity for count-based product ${product.sku} (${product.baseUnit}) must be a whole number`,
    };
  }
  return { ok: true, scaled };
}
