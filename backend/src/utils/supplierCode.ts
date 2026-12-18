import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";

const PREFIX = "SUP-";
const SEQUENCE_FLOOR = 1000;

/**
 * Next org-scoped supplier code: `SUP-1001`, `SUP-1002`, …
 * Ignores codes that do not match `SUP-{digits}`.
 */
export async function allocateNextSupplierCode(
  tx: Prisma.TransactionClient | PrismaClient,
  organizationId: number
): Promise<string> {
  const rows = await tx.supplier.findMany({
    where: {
      organizationId,
      code: { startsWith: PREFIX },
    },
    select: { code: true },
  });

  const pattern = /^SUP-(\d+)$/i;
  let maxSeq = SEQUENCE_FLOOR;
  for (const { code } of rows) {
    const match = pattern.exec(code);
    if (!match) continue;
    const n = Number.parseInt(match[1], 10);
    if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
  }

  return `${PREFIX}${String(maxSeq + 1).padStart(4, "0")}`;
}
