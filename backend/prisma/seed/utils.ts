import type { PrismaClient } from "../../generated/prisma/client.js";
import type {
  ExpenseCategory,
  RoleType,
  ShiftType,
} from "../../generated/prisma/enums.js";

export type SeedClient = PrismaClient;

export function seededRand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function isoDaysAgo(days: number, hourOffset = 10): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hourOffset, Math.floor((days * 17) % 60), 0, 0);
  return d;
}

export function isoDaysFromNow(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(0, 0, 0, 0);
  return d;
}

export const ROLE_NAME_TO_TYPE: Record<string, RoleType> = {
  "Super Admin": "SUPER_ADMIN",
  "Store Owner": "STORE_OWNER",
  "Store Manager": "STORE_MANAGER",
  Cashier: "CASHIER",
  "Inventory Manager": "INVENTORY_MANAGER",
  Accountant: "ACCOUNTANT",
};

export const SHIFT_MAP: Record<string, ShiftType> = {
  "Morning (7AM–3PM)": "MORNING",
  "Evening (3PM–11PM)": "EVENING",
  "General (9AM–6PM)": "GENERAL",
};

export const EXPENSE_CATEGORY_MAP: Record<string, ExpenseCategory> = {
  Rent: "RENT",
  Electricity: "ELECTRICITY",
  "Employee salaries": "EMPLOYEE_SALARIES",
  Transportation: "TRANSPORTATION",
  Maintenance: "MAINTENANCE",
  Miscellaneous: "MISCELLANEOUS",
};

/** Wipe ERP domain tables (keeps auth Role/Permission/Admin for upsert). */
export async function clearErpData(prisma: SeedClient): Promise<void> {
  await prisma.$transaction([
    prisma.returnItem.deleteMany(),
    prisma.returnRecord.deleteMany(),
    prisma.saleItem.deleteMany(),
    prisma.sale.deleteMany(),
    prisma.heldOrderItem.deleteMany(),
    prisma.heldOrder.deleteMany(),
    prisma.cashRegisterSession.deleteMany(),
    prisma.purchaseOrderItem.deleteMany(),
    prisma.purchaseOrder.deleteMany(),
    prisma.stockTransferItem.deleteMany(),
    prisma.stockTransfer.deleteMany(),
    prisma.stockMovement.deleteMany(),
    prisma.stockBatch.deleteMany(),
    prisma.storeStock.deleteMany(),
    prisma.inTransitStock.deleteMany(),
    prisma.productStorePrice.deleteMany(),
    prisma.customerLedgerEntry.deleteMany(),
    prisma.offer.deleteMany(),
    prisma.expense.deleteMany(),
    prisma.auditLog.deleteMany(),
    prisma.product.deleteMany(),
    prisma.category.deleteMany(),
    prisma.brand.deleteMany(),
    prisma.supplier.deleteMany(),
    prisma.customer.deleteMany(),
    prisma.employee.deleteMany(),
    prisma.store.deleteMany(),
    prisma.systemSettings.deleteMany(),
  ]);
}
