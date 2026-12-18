import type { RoleType } from "../../../generated/prisma/enums.js";
import { isoDaysAgo, ROLE_NAME_TO_TYPE, SHIFT_MAP, seededRand, type SeedClient } from "../utils.js";

type StaffDef = [name: string, storeId: string, roleName: string, shiftLabel: string, salary: number];

const STAFF_DEFS: StaffDef[] = [
  ["Yashdeep Singh", "STR-CHD", "Super Admin", "General (9AM–6PM)", 95000],
  ["Ravinder Singh", "STR-CHD", "Store Owner", "General (9AM–6PM)", 85000],
  ["Simranjit Kaur", "STR-CHD", "Store Manager", "Morning (7AM–3PM)", 42000],
  ["Amit Sharma", "STR-MOH", "Store Manager", "Morning (7AM–3PM)", 40000],
  ["Neha Thakur", "STR-PKL", "Store Manager", "Morning (7AM–3PM)", 39000],
  ["Karan Malhotra", "STR-CHD", "Inventory Manager", "General (9AM–6PM)", 34000],
  ["Priya Bansal", "STR-CHD", "Accountant", "General (9AM–6PM)", 38000],
  ["Rohit Verma", "STR-CHD", "Cashier", "Morning (7AM–3PM)", 22000],
  ["Anjali Chauhan", "STR-CHD", "Cashier", "Evening (3PM–11PM)", 22000],
  ["Gurpreet Singh", "STR-CHD", "Inventory Manager", "Evening (3PM–11PM)", 30000],
  ["Manish Kumar", "STR-MOH", "Cashier", "Morning (7AM–3PM)", 21000],
  ["Sonia Devi", "STR-MOH", "Cashier", "Evening (3PM–11PM)", 21000],
  ["Harjinder Singh", "STR-MOH", "Inventory Manager", "General (9AM–6PM)", 31000],
  ["Deepika Joshi", "STR-MOH", "Accountant", "General (9AM–6PM)", 35000],
  ["Vikramjit Gill", "STR-PKL", "Cashier", "Morning (7AM–3PM)", 20500],
  ["Meenakshi Rani", "STR-PKL", "Cashier", "Evening (3PM–11PM)", 20500],
  ["Arjun Mehta", "STR-PKL", "Inventory Manager", "General (9AM–6PM)", 29500],
  ["Rakesh Yadav", "STR-CHD", "Cashier", "Evening (3PM–11PM)", 19500],
  ["Komal Sharma", "STR-MOH", "Cashier", "Morning (7AM–3PM)", 20000],
  ["Sandeep Kumar", "STR-PKL", "Cashier", "Evening (3PM–11PM)", 19500],
];

export type SeedEmployee = {
  id: string;
  name: string;
  storeId: string;
  roleType: RoleType;
};

/** Map employeeId → adminId for role demo logins (one linked staff per role). */
export async function seedEmployees(
  prisma: SeedClient,
  adminIdByEmployeeId: Map<string, number> = new Map(),
): Promise<SeedEmployee[]> {
  const rand = seededRand(42077);
  const employees: SeedEmployee[] = [];

  for (let i = 0; i < STAFF_DEFS.length; i++) {
    const [name, storeId, roleName, shiftLabel, salary] = STAFF_DEFS[i];
    const id = `EMP-${String(i + 1).padStart(3, "0")}`;
    const roleType = ROLE_NAME_TO_TYPE[roleName];
    const shift = SHIFT_MAP[shiftLabel] ?? "GENERAL";
    const email = `${name.toLowerCase().replace(/\s+/g, ".")}@freshmarterp.in`;
    const linkedAdminId = adminIdByEmployeeId.get(id) ?? null;

    await prisma.employee.upsert({
      where: { id },
      update: {
        employeeCode: `FM-EMP-${101 + i}`,
        name,
        email,
        phone: `+91 9876${String(100000 + i * 4321).slice(0, 6)}`,
        storeId,
        roleType,
        shift,
        salary,
        attendancePercent: Math.round(88 + rand() * 11),
        joinedAt: isoDaysAgo(90 + i * 24),
        active: true,
        adminId: linkedAdminId,
      },
      create: {
        id,
        employeeCode: `FM-EMP-${101 + i}`,
        name,
        email,
        phone: `+91 9876${String(100000 + i * 4321).slice(0, 6)}`,
        storeId,
        roleType,
        shift,
        salary,
        attendancePercent: Math.round(88 + rand() * 11),
        joinedAt: isoDaysAgo(90 + i * 24),
        active: true,
        adminId: linkedAdminId,
      },
    });

    employees.push({ id, name, storeId, roleType });
  }

  console.log(`✅ Employees seeded: ${employees.length}`);
  return employees;
}
