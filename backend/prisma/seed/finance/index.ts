import type { SeedProduct } from "../catalog/index.js";
import type { SeedCustomer } from "../customers/index.js";
import type { SeedSupplier } from "../suppliers/index.js";
import { EXPENSE_CATEGORY_MAP, isoDaysAgo, type SeedClient } from "../utils.js";

export async function seedFinance(
  prisma: SeedClient,
  products: SeedProduct[],
  customers: SeedCustomer[],
  suppliers: SeedSupplier[],
  sampleInvoiceNo: string,
): Promise<void> {
  const expenseDefs: [string, string, string, number, number][] = [
    ["STR-CHD", "Rent", "Sector 17 Showroom Monthly Lease", 115000, 5],
    ["STR-MOH", "Rent", "Mohali Phase 7 Store Lease", 78000, 5],
    ["STR-PKL", "Rent", "Panchkula Sec 11 Store Lease", 68000, 5],
    ["STR-CHD", "Electricity", "PSPCL Commercial Electricity & Cold Storage", 26400, 8],
    ["STR-MOH", "Electricity", "Store Lighting & Deep Freezers Bill", 18900, 8],
    ["STR-PKL", "Electricity", "UHBVN Commercial Meter Bill", 16200, 8],
    ["STR-CHD", "Employee salaries", "Monthly Staff Payroll — Sector 17", 210000, 10],
    ["STR-MOH", "Employee salaries", "Monthly Staff Payroll — Mohali", 148000, 10],
    ["STR-PKL", "Employee salaries", "Monthly Staff Payroll — Panchkula", 132000, 10],
    ["STR-CHD", "Transportation", "Inter-store logistics & Mandi tempo freight", 14500, 3],
    ["STR-MOH", "Maintenance", "POS thermal printer & chiller servicing", 6800, 6],
    ["STR-PKL", "Miscellaneous", "Carry bags, barcode rolls & housekeeping", 5400, 2],
  ];

  for (let i = 0; i < expenseDefs.length; i++) {
    const [storeId, catLabel, description, amount, daysAgo] = expenseDefs[i];
    const id = `EXP-${String(i + 1).padStart(3, "0")}`;
    const paymentMode = i % 3 === 0 ? "BANK" : i % 3 === 1 ? "UPI" : "CASH";

    await prisma.expense.upsert({
      where: { id },
      update: {
        storeId,
        category: EXPENSE_CATEGORY_MAP[catLabel],
        description,
        amount,
        date: isoDaysAgo(daysAgo),
        paymentMode,
        recordedBy: "Priya Bansal",
        staffId: "EMP-007",
      },
      create: {
        id,
        storeId,
        category: EXPENSE_CATEGORY_MAP[catLabel],
        description,
        amount,
        date: isoDaysAgo(daysAgo),
        paymentMode,
        recordedBy: "Priya Bansal",
        staffId: "EMP-007",
      },
    });
  }

  const returns = [
    {
      id: "RET-001",
      returnNo: "RTN-2026-011",
      type: "CUSTOMER" as const,
      storeId: "STR-CHD",
      referenceNo: sampleInvoiceNo || "FM-INV-260295",
      partyName: customers[2]?.name ?? "Walk-in",
      totalAmount: 162,
      reason: "Customer bought wrong variant, seal intact",
      refundMethod: "UPI" as const,
      status: "COMPLETED" as const,
      createdAt: isoDaysAgo(2),
      items: [
        {
          productId: "PRD-020",
          productName: products[19].name,
          quantity: 1,
          refundAmount: 162,
          restockable: true,
        },
      ],
    },
    {
      id: "RET-002",
      returnNo: "RTN-2026-012",
      type: "SUPPLIER" as const,
      storeId: "STR-MOH",
      referenceNo: "PO-2026-082",
      partyName: suppliers[2]?.name ?? "Supplier",
      totalAmount: 468,
      reason: "Short expiry batch delivered",
      refundMethod: "UDHAAR_ADJUST" as const,
      status: "APPROVED" as const,
      createdAt: isoDaysAgo(1),
      items: [
        {
          productId: "PRD-030",
          productName: products[29].name,
          quantity: 6,
          refundAmount: 468,
          restockable: false,
        },
      ],
    },
  ];

  for (const ret of returns) {
    const { items, ...header } = ret;
    await prisma.returnRecord.upsert({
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

  console.log(`✅ Finance seeded: ${expenseDefs.length} expenses, ${returns.length} returns`);
}
