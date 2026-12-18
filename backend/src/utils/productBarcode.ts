import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";

export type BarcodeFormat = "EAN-13" | "CODE-128";

const SEQUENCE_FLOOR = 0;
const DEFAULT_EAN_PREFIX = "890";
const DEFAULT_CODE128_PREFIX = "FM";

/** EAN-13 check digit for a 12-digit numeric body. */
export function ean13CheckDigit(digits12: string): string {
  if (!/^\d{12}$/.test(digits12)) {
    throw new Error("EAN-13 body must be exactly 12 digits");
  }
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const n = Number(digits12[i]);
    sum += i % 2 === 0 ? n : n * 3;
  }
  return String((10 - (sum % 10)) % 10);
}

export function buildEan13(digits12: string): string {
  return `${digits12}${ean13CheckDigit(digits12)}`;
}

function sanitizeEanPrefix(raw: string | null | undefined): string {
  const digits = (raw ?? "").replace(/\D/g, "");
  const prefix = (digits || DEFAULT_EAN_PREFIX).slice(0, 7);
  return prefix.length >= 1 ? prefix : DEFAULT_EAN_PREFIX;
}

function sanitizeCode128Prefix(raw: string | null | undefined): string {
  const cleaned = (raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9\-]/g, "")
    .slice(0, 12);
  return cleaned || DEFAULT_CODE128_PREFIX;
}

/**
 * Next org-scoped barcode from Organization.barcodeFormat / barcodePrefix.
 * - EAN-13: `{prefix}{seq}` (12 digits) + check digit → 13 digits
 * - CODE-128: `{PREFIX}{####}` alphanumeric
 */
export async function allocateNextProductBarcode(
  tx: Prisma.TransactionClient | PrismaClient,
  organizationId: number,
): Promise<{ barcode: string; format: BarcodeFormat }> {
  const org = await tx.organization.findUnique({
    where: { id: organizationId },
    select: { barcodeFormat: true, barcodePrefix: true },
  });

  const format: BarcodeFormat = org?.barcodeFormat === "CODE-128" ? "CODE-128" : "EAN-13";

  if (format === "EAN-13") {
    const prefix = sanitizeEanPrefix(org?.barcodePrefix);
    const seqWidth = 12 - prefix.length;
    const rows = await tx.product.findMany({
      where: {
        organizationId,
        barcode: { startsWith: prefix },
      },
      select: { barcode: true },
    });

    const pattern = new RegExp(`^${prefix}(\\d{${seqWidth}})\\d$`);
    let maxSeq = SEQUENCE_FLOOR;
    for (const { barcode } of rows) {
      if (!barcode || barcode.length !== 13 || !/^\d{13}$/.test(barcode)) continue;
      const match = pattern.exec(barcode);
      if (!match) continue;
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }

    const nextSeq = String(maxSeq + 1).padStart(seqWidth, "0");
    if (nextSeq.length > seqWidth) {
      throw new Error("EAN-13 sequence space exhausted for this barcode prefix");
    }
    return { barcode: buildEan13(`${prefix}${nextSeq}`), format };
  }

  const prefix = sanitizeCode128Prefix(org?.barcodePrefix);
  const rows = await tx.product.findMany({
    where: {
      organizationId,
      barcode: { startsWith: prefix },
    },
    select: { barcode: true },
  });

  const pattern = new RegExp(
    `^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\d+)$`,
    "i",
  );
  let maxSeq = SEQUENCE_FLOOR;
  for (const { barcode } of rows) {
    if (!barcode) continue;
    const match = pattern.exec(barcode);
    if (!match) continue;
    const n = Number.parseInt(match[1], 10);
    if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
  }

  return {
    barcode: `${prefix}${String(maxSeq + 1).padStart(6, "0")}`,
    format,
  };
}
