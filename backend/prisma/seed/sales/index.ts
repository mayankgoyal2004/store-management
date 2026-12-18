import type { PaymentMethod } from "../../../generated/prisma/enums.js";
import type { SeedProduct } from "../catalog/index.js";
import type { SeedCustomer } from "../customers/index.js";
import type { SeedEmployee } from "../employees/index.js";
import { STORE_IDS } from "../stores/index.js";
import { isoDaysAgo, seededRand, type SeedClient } from "../utils.js";

export async function seedSales(
  prisma: SeedClient,
  products: SeedProduct[],
  employees: SeedEmployee[],
  customers: SeedCustomer[],
): Promise<string[]> {
  const rand = seededRand(42077);
  const payMethods: PaymentMethod[] = ["UPI", "UPI", "CASH", "CASH", "CARD", "SPLIT", "UDHAAR"];
  const invoiceNos: string[] = [];

  for (let i = 0; i < 200; i++) {
    const dayAgo = i < 18 ? 0 : Math.floor(rand() * 29) + 1;
    const storeId = STORE_IDS[i % 3];
    const storeCashiers = employees.filter((e) => e.storeId === storeId);
    const cashier = storeCashiers[i % storeCashiers.length];
    const cust = i % 4 === 0 ? null : customers[Math.floor(rand() * customers.length)];
    const itemCount = 2 + Math.floor(rand() * 5);

    const items: {
      productId: string;
      productName: string;
      sku: string;
      unit: string;
      quantity: number;
      unitPrice: number;
      costPrice: number;
      discount: number;
      taxRate: number;
      taxAmount: number;
      total: number;
    }[] = [];

    let subtotal = 0;
    let taxTotal = 0;
    let itemDiscount = 0;

    for (let j = 0; j < itemCount; j++) {
      const p = products[Math.floor(rand() * products.length)];
      const qty = p.isWeightBased
        ? Number((0.5 + Math.floor(rand() * 5) * 0.5).toFixed(2))
        : 1 + Math.floor(rand() * 3);
      const disc = rand() > 0.85 ? Math.round(p.sellingPrice * 0.05) : 0;
      const lineSub = p.sellingPrice * qty - disc;
      const tax = Number(((lineSub * p.taxRate) / (100 + p.taxRate)).toFixed(2));
      subtotal += p.sellingPrice * qty;
      itemDiscount += disc;
      taxTotal += tax;
      items.push({
        productId: p.id,
        productName: p.name,
        sku: p.sku,
        unit: p.unit,
        quantity: qty,
        unitPrice: p.sellingPrice,
        costPrice: p.purchasePrice,
        discount: disc,
        taxRate: p.taxRate,
        taxAmount: tax,
        total: Number(lineSub.toFixed(2)),
      });
    }

    const invoiceDiscount = rand() > 0.8 ? 50 : 0;
    const grandTotal = Math.max(0, Number((subtotal - itemDiscount - invoiceDiscount).toFixed(2)));
    const pm = cust
      ? payMethods[Math.floor(rand() * payMethods.length)]
      : payMethods[Math.floor(rand() * 5)];

    const saleId = `SAL-${String(200 - i).padStart(4, "0")}`;
    const invoiceNo = `FM-INV-${260100 + (200 - i)}`;
    invoiceNos.push(invoiceNo);

    await prisma.sale.create({
      data: {
        id: saleId,
        invoiceNo,
        storeId,
        customerId: cust?.id ?? null,
        customerName: cust?.name ?? "Walk-in Customer",
        cashierId: cashier.id,
        cashierName: cashier.name,
        subtotal: Number(subtotal.toFixed(2)),
        itemDiscount: Number(itemDiscount.toFixed(2)),
        invoiceDiscount,
        taxTotal: Number(taxTotal.toFixed(2)),
        grandTotal,
        paymentMethod: pm,
        status: "COMPLETED",
        createdAt: isoDaysAgo(dayAgo, 9 + (i % 12)),
        items: { create: items },
      },
    });
  }

  await prisma.cashRegisterSession.upsert({
    where: { id: "REG-001" },
    update: {
      storeId: "STR-CHD",
      cashierId: "EMP-008",
      cashierName: "Rohit Verma",
      openedAt: isoDaysAgo(0, 8),
      openingCash: 10000,
      cashSales: 14250,
      cashRefunds: 0,
      expectedClosingCash: 24250,
      status: "OPEN",
    },
    create: {
      id: "REG-001",
      storeId: "STR-CHD",
      cashierId: "EMP-008",
      cashierName: "Rohit Verma",
      openedAt: isoDaysAgo(0, 8),
      openingCash: 10000,
      cashSales: 14250,
      cashRefunds: 0,
      expectedClosingCash: 24250,
      status: "OPEN",
    },
  });

  console.log(`✅ Sales seeded: 200 transactions + open register session`);
  return invoiceNos;
}
