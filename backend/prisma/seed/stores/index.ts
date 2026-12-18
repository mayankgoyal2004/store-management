import type { SeedClient } from "../utils.js";

export const STORE_IDS = ["STR-CHD", "STR-MOH", "STR-PKL"] as const;

export async function seedStores(prisma: SeedClient): Promise<void> {
  const stores = [
    {
      id: "STR-CHD",
      code: "FM-CHD-01",
      name: "FreshMart Sector 17 (Flagship)",
      city: "Chandigarh",
      address: "SCO 42-43, Sector 17-E, Chandigarh 160017",
      phone: "+91 172 4012201",
      email: "sector17@freshmarterp.in",
      gstin: "04AABCF4512K1Z5",
      openedAt: new Date("2022-04-12"),
    },
    {
      id: "STR-MOH",
      code: "FM-MOH-02",
      name: "FreshMart Mohali Phase 7",
      city: "Mohali",
      address: "SCF 18, Phase 7 Market, SAS Nagar, Mohali 160062",
      phone: "+91 172 4012202",
      email: "mohali7@freshmarterp.in",
      gstin: "03AABCF4512K1Z8",
      openedAt: new Date("2023-08-05"),
    },
    {
      id: "STR-PKL",
      code: "FM-PKL-03",
      name: "FreshMart Panchkula Sec 11",
      city: "Panchkula",
      address: "SCO 9, Sector 11 Main Market, Panchkula 134109",
      phone: "+91 172 4012203",
      email: "panchkula11@freshmarterp.in",
      gstin: "06AABCF4512K1Z1",
      openedAt: new Date("2024-02-20"),
    },
  ];

  for (const store of stores) {
    await prisma.store.upsert({
      where: { id: store.id },
      update: { ...store, active: true, managerId: null },
      create: { ...store, active: true },
    });
  }

  console.log(`✅ Stores seeded: ${stores.length}`);
}

export async function linkStoreManagers(prisma: SeedClient): Promise<void> {
  const links: [string, string][] = [
    ["STR-CHD", "EMP-003"],
    ["STR-MOH", "EMP-004"],
    ["STR-PKL", "EMP-005"],
  ];
  for (const [storeId, managerId] of links) {
    await prisma.store.update({
      where: { id: storeId },
      data: { managerId },
    });
  }
  console.log("✅ Store managers linked");
}
