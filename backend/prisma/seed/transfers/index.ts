import type { SeedProduct } from "../catalog/index.js";
import { isoDaysAgo, type SeedClient } from "../utils.js";

export async function seedTransfers(
  prisma: SeedClient,
  products: SeedProduct[],
): Promise<void> {
  const transfers = [
    {
      id: "TRF-001",
      transferNo: "TRF-2026-101",
      sourceStoreId: "STR-CHD",
      destinationStoreId: "STR-MOH",
      status: "REQUESTED" as const,
      requestedBy: "Amit Sharma",
      approvedBy: null as string | null,
      createdAt: isoDaysAgo(1),
      updatedAt: isoDaysAgo(1),
      notes: "Weekend rush restock for Mohali Phase 7",
      items: [
        { productId: "PRD-001", productName: products[0].name, quantity: 15 },
        { productId: "PRD-020", productName: products[19].name, quantity: 20 },
      ],
    },
    {
      id: "TRF-002",
      transferNo: "TRF-2026-102",
      sourceStoreId: "STR-CHD",
      destinationStoreId: "STR-PKL",
      status: "IN_TRANSIT" as const,
      requestedBy: "Neha Thakur",
      approvedBy: "Simranjit Kaur",
      createdAt: isoDaysAgo(2),
      updatedAt: isoDaysAgo(1),
      notes: "Dispatched via Mini-Tempo PB65-AB-4412",
      items: [{ productId: "PRD-057", productName: products[56].name, quantity: 12 }],
    },
    {
      id: "TRF-003",
      transferNo: "TRF-2026-103",
      sourceStoreId: "STR-MOH",
      destinationStoreId: "STR-PKL",
      status: "RECEIVED" as const,
      requestedBy: "Neha Thakur",
      approvedBy: "Amit Sharma",
      createdAt: isoDaysAgo(6),
      updatedAt: isoDaysAgo(5),
      notes: "Received in full condition",
      items: [{ productId: "PRD-083", productName: products[82].name, quantity: 10 }],
    },
  ];

  for (const tr of transfers) {
    const { items, ...header } = tr;
    await prisma.stockTransfer.upsert({
      where: { id: header.id },
      update: {
        ...header,
        items: {
          deleteMany: {},
          create: items,
        },
      },
      create: {
        ...header,
        items: { create: items },
      },
    });
  }

  console.log(`✅ Stock transfers seeded: ${transfers.length}`);
}
