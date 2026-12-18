import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";

const SEQUENCE_FLOOR = 1000;

/** Build `FM-DRY` style prefix from a category slug (e.g. dairy-bakery → DAI). */
export function productSkuPrefixFromSlug(slug: string | null | undefined): string {
  const cleaned = (slug ?? "prd").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const part = (cleaned.slice(0, 3) || "PRD").padEnd(3, "X");
  return `FM-${part}-`;
}

/**
 * Next org-scoped SKU for a prefix: `FM-DAI-1001`, `FM-DAI-1002`, …
 * Ignores SKUs that do not match `{prefix}{digits}`.
 */
export async function allocateNextProductSku(
  tx: Prisma.TransactionClient | PrismaClient,
  organizationId: number,
  categorySlug?: string | null,
): Promise<string> {
  const prefix = productSkuPrefixFromSlug(categorySlug);
  const rows = await tx.product.findMany({
    where: {
      organizationId,
      sku: { startsWith: prefix },
    },
    select: { sku: true },
  });

  const pattern = new RegExp(
    `^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\d+)$`,
    "i",
  );
  let maxSeq = SEQUENCE_FLOOR;
  for (const { sku } of rows) {
    const match = pattern.exec(sku);
    if (!match) continue;
    const n = Number.parseInt(match[1], 10);
    if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
  }

  return `${prefix}${String(maxSeq + 1).padStart(4, "0")}`;
}
