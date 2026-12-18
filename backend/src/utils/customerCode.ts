import type { Prisma } from "../../generated/prisma/client.js";

const SEQUENTIAL_CODE = /^CUST-(\d+)$/i;
/** When no sequential codes exist yet, first assigned code is CUST-1001. */
const SEQUENCE_FLOOR = 1000;

/**
 * Next org-scoped customer code in `CUST-1001`, `CUST-1002`, … form.
 * Ignores non-numeric suffixes (e.g. legacy nanoid codes).
 */
export async function allocateNextCustomerCode(
  tx: Prisma.TransactionClient,
  organizationId: number,
): Promise<string> {
  const rows = await tx.customer.findMany({
    where: {
      organizationId,
      code: { startsWith: "CUST-" },
    },
    select: { code: true },
  });

  let maxSeq = SEQUENCE_FLOOR;
  for (const { code } of rows) {
    const match = SEQUENTIAL_CODE.exec(code);
    if (!match) continue;
    const n = Number.parseInt(match[1], 10);
    if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
  }

  const next = maxSeq + 1;
  return `CUST-${String(next).padStart(4, "0")}`;
}
