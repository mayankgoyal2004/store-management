import type { SeedProduct } from "../catalog/index.js";
import { isoDaysAgo, isoDaysFromNow, type SeedClient } from "../utils.js";

export async function seedProcurement(
  prisma: SeedClient,
  products: SeedProduct[],
): Promise<void> {
  const orders = [
    {
      id: "PO-001",
      poNumber: "PO-2026-081",
      supplierId: "SUP-01",
      storeId: "STR-CHD",
      status: "ORDERED" as const,
      paymentStatus: "UNPAID" as const,
      paidAmount: 0,
      items: [
        { productId: "PRD-001", productName: products[0].name, orderedQty: 50, receivedQty: 0, unitCost: 415, taxRate: 5 },
        { productId: "PRD-003", productName: products[2].name, orderedQty: 30, receivedQty: 0, unitCost: 780, taxRate: 5 },
      ],
      subtotal: 44150,
      taxTotal: 2207.5,
      grandTotal: 46357.5,
      createdAt: isoDaysAgo(3),
      expectedDate: isoDaysFromNow(2),
      grnNumbers: [] as string[],
    },
    {
      id: "PO-002",
      poNumber: "PO-2026-082",
      supplierId: "SUP-03",
      storeId: "STR-MOH",
      status: "PARTIALLY_RECEIVED" as const,
      paymentStatus: "PARTIAL" as const,
      paidAmount: 15000,
      items: [
        { productId: "PRD-028", productName: products[27].name, orderedQty: 120, receivedQty: 80, unitCost: 61, taxRate: 5 },
        { productId: "PRD-032", productName: products[31].name, orderedQty: 60, receivedQty: 60, unitCost: 255, taxRate: 5 },
      ],
      subtotal: 22620,
      taxTotal: 1131,
      grandTotal: 23751,
      createdAt: isoDaysAgo(5),
      expectedDate: isoDaysFromNow(1),
      grnNumbers: ["GRN-26082-1"],
    },
    {
      id: "PO-003",
      poNumber: "PO-2026-083",
      supplierId: "SUP-06",
      storeId: "STR-PKL",
      status: "COMPLETED" as const,
      paymentStatus: "PAID" as const,
      paidAmount: 38220,
      items: [
        { productId: "PRD-020", productName: products[19].name, orderedQty: 100, receivedQty: 100, unitCost: 138, taxRate: 5 },
        { productId: "PRD-023", productName: products[22].name, orderedQty: 40, receivedQty: 40, unitCost: 565, taxRate: 5 },
      ],
      subtotal: 36400,
      taxTotal: 1820,
      grandTotal: 38220,
      createdAt: isoDaysAgo(10),
      expectedDate: isoDaysAgo(7),
      grnNumbers: ["GRN-26083-1"],
    },
  ];

  for (const po of orders) {
    const { items, ...header } = po;
    await prisma.purchaseOrder.upsert({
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

  console.log(`✅ Purchase orders seeded: ${orders.length}`);
}
