import type { MembershipTier, PrismaClient } from "../../../generated/prisma/client.js";
import type { DemoSeedContext } from "../types.js";

export const demoOrder = 40;
export const demoName = "customers";

export type SeedCustomer = {
  id: string;
  code: string;
  name: string;
  phone: string;
};

const FIRST_NAMES = [
  "Aarav",
  "Rohan",
  "Priya",
  "Simran",
  "Vikram",
  "Neha",
  "Karan",
  "Pooja",
  "Gaurav",
  "Ananya",
  "Jaspreet",
  "Harsh",
  "Meera",
  "Tarun",
  "Kavita",
];
const LAST_NAMES = [
  "Sharma",
  "Gill",
  "Verma",
  "Bansal",
  "Sandhu",
  "Kapoor",
  "Aggarwal",
  "Mehta",
  "Kaur",
  "Chauhan",
  "Joshi",
  "Malhotra",
  "Arora",
  "Thakur",
  "Sidhu",
];
const CITIES = ["Chandigarh", "Mohali", "Panchkula"];
const MEMBERSHIP_TIERS: MembershipTier[] = ["REGULAR", "SILVER", "GOLD", "PLATINUM"];

export async function seedCustomers(
  prisma: PrismaClient,
  ctx: { organizationId: number },
): Promise<SeedCustomer[]> {
  const { organizationId } = ctx;
  const customers: SeedCustomer[] = [];

  for (let i = 0; i < 15; i++) {
    const fn = FIRST_NAMES[i % FIRST_NAMES.length];
    const ln = LAST_NAMES[(i * 3) % LAST_NAMES.length];
    const code = `CUST-${String(1001 + i)}`;
    const name = `${fn} ${ln}`;
    const phone = `+91 9815${String(100000 + i * 1987).slice(0, 6)}`;
    const email = `${fn.toLowerCase()}.${ln.toLowerCase()}${i}@example.in`;
    const address = `House ${104 + i * 7}, Sector ${15 + (i % 35)}, ${CITIES[i % 3]}`;
    const membershipTier = MEMBERSHIP_TIERS[Math.min(3, Math.floor(i / 4))];

    const row = await prisma.customer.upsert({
      where: {
        organizationId_code: {
          organizationId,
          code,
        },
      },
      update: {
        name,
        phone,
        email,
        address,
        membershipTier,
        isActive: true,
        archivedAt: null,
      },
      create: {
        organizationId,
        code,
        name,
        phone,
        email,
        address,
        membershipTier,
      },
    });

    customers.push({
      id: String(row.id),
      code: row.code,
      name: row.name,
      phone: row.phone,
    });
  }

  console.log(`✅ Customers seeded: ${customers.length} (org=${organizationId})`);
  return customers;
}

/** Opt-in hook for `npm run db:seed -- --demo` auto-discovery. */
export async function seedDemo(prisma: PrismaClient, ctx: DemoSeedContext) {
  return seedCustomers(prisma, { organizationId: ctx.organization.id });
}
