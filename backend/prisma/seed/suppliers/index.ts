import type { SeedClient } from "../utils.js";

export type SeedSupplier = { id: string; name: string };

export async function seedSuppliers(prisma: SeedClient): Promise<SeedSupplier[]> {
  const defs: [string, string, string, string, number, number][] = [
    ["Punjab Agro Distributors Pvt Ltd", "Harpreet Singh Gill", "03AAACP2134F1Z2", "Net 15 Days", 645000, 82400],
    ["Tricity FMCG Wholesale Hub", "Rajesh Aggarwal", "04AABCT8841M1Z7", "Net 30 Days", 912000, 145000],
    ["Shivalik Dairy & Cold Chain", "Sukhdev Sharma", "03AAECS5521Q1Z9", "Net 7 Days", 428000, 34200],
    ["Kisan Mandi Fresh Produce Co.", "Gurmeet Singh", "03AAAFK9912R1Z4", "COD / Weekly", 310000, 18500],
    ["Chandigarh Spice & Masala Depot", "Vikas Bansal", "04AABCS1120E1Z1", "Net 15 Days", 245000, 41000],
    ["Haryana Edible Oils Agency", "Manoj Mittal", "06AAACH6723L1Z3", "Net 30 Days", 534000, 96000],
    ["North India Beverage Supply", "Rohan Kapoor", "04AABCN4451P1Z8", "Net 15 Days", 380000, 29000],
    ["Mohali Staples & Pulses Mill", "Balwinder Kaur", "03AAECM7718A1Z5", "Net 21 Days", 492000, 63500],
    ["Satluj Home & Hygiene Trade", "Deepak Jindal", "03AAECS2214G1Z0", "Net 30 Days", 298000, 52000],
    ["Panchkula Confectionery Mart", "Anil Verma", "06AABCP3349N1Z6", "Net 15 Days", 215000, 19800],
    ["Himalayan Dry Fruits Traders", "Farooq Ahmed", "04AAACH9012B1Z2", "Net 30 Days", 340000, 74000],
    ["Amrit Bakery & Confectioners", "Navjot Sandhu", "03AAECA6612T1Z1", "Weekly", 142000, 8900],
    ["Apex Personal Care Agencies", "Pooja Malhotra", "04AABCA1982D1Z4", "Net 30 Days", 276000, 38000],
    ["GrainLine Basmati Exports", "Satish Jindal", "06AAACG4421H1Z9", "Net 21 Days", 418000, 55000],
    ["EcoPack Retail Supplies", "Nitin Arora", "03AAECE7789K1Z3", "Net 15 Days", 95000, 0],
  ];

  const suppliers: SeedSupplier[] = [];
  for (let i = 0; i < defs.length; i++) {
    const [name, contactPerson, gstin, paymentTerms, totalPurchases, outstandingBalance] = defs[i];
    const id = `SUP-${String(i + 1).padStart(2, "0")}`;
    await prisma.supplier.upsert({
      where: { id },
      update: {
        name,
        contactPerson,
        phone: `+91 98${String(14000000 + i * 712341).slice(0, 8)}`,
        email: `orders@${name.toLowerCase().replace(/[^a-z]/g, "").slice(0, 12)}.in`,
        address: `Plot ${12 + i * 3}, Industrial Area Phase ${(i % 2) + 1}, Chandigarh`,
        gstin,
        paymentTerms,
        totalPurchases,
        outstandingBalance,
        active: true,
      },
      create: {
        id,
        name,
        contactPerson,
        phone: `+91 98${String(14000000 + i * 712341).slice(0, 8)}`,
        email: `orders@${name.toLowerCase().replace(/[^a-z]/g, "").slice(0, 12)}.in`,
        address: `Plot ${12 + i * 3}, Industrial Area Phase ${(i % 2) + 1}, Chandigarh`,
        gstin,
        paymentTerms,
        totalPurchases,
        outstandingBalance,
        active: true,
      },
    });
    suppliers.push({ id, name });
  }

  console.log(`✅ Suppliers seeded: ${suppliers.length}`);
  return suppliers;
}
