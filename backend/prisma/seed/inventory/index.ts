import type { StockMovementType } from "../../../generated/prisma/enums.js";
import type { SeedProduct } from "../catalog/index.js";
import type { SeedEmployee } from "../employees/index.js";
import { STORE_IDS } from "../stores/index.js";
import { isoDaysAgo, isoDaysFromNow, seededRand, type SeedClient } from "../utils.js";

export async function seedInventory(
  prisma: SeedClient,
  products: SeedProduct[],
  employees: SeedEmployee[],
): Promise<Record<string, Record<string, number>>> {
  const rand = seededRand(42077);
  const stock: Record<string, Record<string, number>> = {};

  for (let sIdx = 0; sIdx < STORE_IDS.length; sIdx++) {
    const storeId = STORE_IDS[sIdx];
    stock[storeId] = {};

    for (let pIdx = 0; pIdx < products.length; pIdx++) {
      const p = products[pIdx];
      let qty = Math.floor(25 + rand() * 85);
      if ((pIdx + sIdx) % 13 === 0) qty = Math.floor(3 + rand() * 9);
      if ((pIdx + sIdx * 3) % 37 === 0) qty = 0;
      stock[storeId][p.id] = qty;

      await prisma.storeStock.upsert({
        where: { storeId_productId: { storeId, productId: p.id } },
        update: { quantity: qty },
        create: { storeId, productId: p.id, quantity: qty },
      });

      if (qty > 0) {
        let expDays = 120 + Math.floor(rand() * 240);
        if (p.categoryId === "CAT-04") expDays = (pIdx + sIdx) % 4 === 0 ? -3 : 6 + (pIdx % 14);
        else if (p.categoryId === "CAT-05") expDays = 4 + (pIdx % 7);
        else if ((pIdx + sIdx) % 19 === 0) expDays = 10 + (pIdx % 18);

        const batchId = `BCH-${storeId.slice(4)}-${String(pIdx + 1).padStart(3, "0")}`;
        const batchNumber = `B${2600 + pIdx}${sIdx + 1}`;

        await prisma.stockBatch.upsert({
          where: { id: batchId },
          update: {
            batchNumber,
            mfgDate: isoDaysAgo(45 + (pIdx % 40)),
            expiryDate: isoDaysFromNow(expDays),
            quantity: qty,
            costPrice: p.purchasePrice,
          },
          create: {
            id: batchId,
            productId: p.id,
            storeId,
            batchNumber,
            mfgDate: isoDaysAgo(45 + (pIdx % 40)),
            expiryDate: isoDaysFromNow(expDays),
            quantity: qty,
            costPrice: p.purchasePrice,
          },
        });
      }
    }
  }

  const types: StockMovementType[] = [
    "STOCK_IN",
    "SALE",
    "DAMAGED",
    "EXPIRED",
    "ADJUSTMENT",
    "PURCHASE_GRN",
  ];

  for (let i = 0; i < 24; i++) {
    const p = products[i * 3];
    if (!p) continue;
    const storeId = STORE_IDS[i % 3];
    const mt = types[i % types.length];
    const prev = stock[storeId][p.id] ?? 30;
    const delta = mt === "STOCK_IN" || mt === "PURCHASE_GRN" ? 20 : -3;
    const staff = employees[i % 6];

    await prisma.stockMovement.create({
      data: {
        id: `MOV-${1000 + i}`,
        productId: p.id,
        storeId,
        batchNumber: `B26${10 + i}`,
        movementType: mt,
        previousQty: Math.max(0, prev - delta),
        movementQty: delta,
        updatedQty: prev,
        reason:
          mt === "DAMAGED"
            ? "Torn packaging during unloading"
            : mt === "EXPIRED"
              ? "Passed shelf-life expiry date"
              : mt === "PURCHASE_GRN"
                ? "GRN Stock Received from Supplier"
                : "Routine store inventory operation",
        staffId: staff?.id,
        staffName: staff?.name ?? "System",
        referenceNo: mt === "PURCHASE_GRN" ? `GRN-260${i}` : `REF-${4500 + i}`,
        timestamp: isoDaysAgo(i % 14, 11),
      },
    });
  }

  await prisma.inTransitStock.upsert({
    where: { productId: "PRD-057" },
    update: { quantity: 12 },
    create: { productId: "PRD-057", quantity: 12 },
  });

  console.log("✅ Inventory seeded: store stock, batches, movements, in-transit");
  return stock;
}
