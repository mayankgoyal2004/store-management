import type { PrismaClient } from "../../../generated/prisma/client.js";
import { isoDaysAgo, isoDaysFromNow } from "../utils.js";
import type { DemoSeedContext } from "../types.js";

export const demoOrder = 50;
export const demoName = "offers";

/**
 * Demo offers keyed to fixtures created by `demo/index.ts`
 * (stores FM-CHD-01 / FM-MOH-02, category dairy-bakery, product FM-PRD-2001).
 */
export async function seedOffers(
  prisma: PrismaClient,
  ctx: { organizationId: number },
): Promise<number> {
  const { organizationId } = ctx;

  const [storeA, storeB, dairyCategory, tomato] = await Promise.all([
    prisma.store.findUnique({
      where: { organizationId_code: { organizationId, code: "FM-CHD-01" } },
      select: { id: true },
    }),
    prisma.store.findUnique({
      where: { organizationId_code: { organizationId, code: "FM-MOH-02" } },
      select: { id: true },
    }),
    prisma.category.findUnique({
      where: { organizationId_slug: { organizationId, slug: "dairy-bakery" } },
      select: { id: true },
    }),
    prisma.product.findUnique({
      where: { organizationId_sku: { organizationId, sku: "FM-PRD-2001" } },
      select: { id: true },
    }),
  ]);

  const startDate = isoDaysAgo(10);
  const endDate = isoDaysFromNow(45);

  const demoOffers = [
    {
      code: "FRESH10",
      name: "FreshMart Welcome 10% Off",
      type: "PERCENTAGE" as const,
      value: "10.00",
      scope: "ALL" as const,
      categoryId: null as number | null,
      productId: null as number | null,
      storeId: null as number | null,
      minOrderAmount: "500.00",
      isActive: true,
    },
    {
      code: "DAIRY50",
      name: "Dairy & Bakery Flat ₹50 Off",
      type: "FIXED" as const,
      value: "50.00",
      scope: "CATEGORY" as const,
      categoryId: dairyCategory?.id ?? null,
      productId: null,
      storeId: storeA?.id ?? null,
      minOrderAmount: "400.00",
      isActive: true,
    },
    {
      code: "BOGO-TOMATO",
      name: "Buy 1 Get 1 Fresh Tomatoes",
      type: "BOGO" as const,
      value: "0.00",
      scope: "PRODUCT" as const,
      categoryId: null,
      productId: tomato?.id ?? null,
      storeId: null,
      minOrderAmount: "0.00",
      isActive: true,
    },
    {
      code: "MOHALI15",
      name: "Mohali Store 15% Weekend Saver",
      type: "PERCENTAGE" as const,
      value: "15.00",
      scope: "ALL" as const,
      categoryId: null,
      productId: null,
      storeId: storeB?.id ?? null,
      minOrderAmount: "300.00",
      isActive: false,
    },
  ].filter((offer) => {
    if (offer.scope === "CATEGORY" && offer.categoryId == null) return false;
    if (offer.scope === "PRODUCT" && offer.productId == null) return false;
    return true;
  });

  for (const offer of demoOffers) {
    await prisma.offer.upsert({
      where: {
        organizationId_code: { organizationId, code: offer.code },
      },
      update: {
        name: offer.name,
        type: offer.type,
        value: offer.value,
        scope: offer.scope,
        categoryId: offer.categoryId,
        productId: offer.productId,
        storeId: offer.storeId,
        minOrderAmount: offer.minOrderAmount,
        startDate,
        endDate,
        isActive: offer.isActive,
        archivedAt: null,
      },
      create: {
        organizationId,
        code: offer.code,
        name: offer.name,
        type: offer.type,
        value: offer.value,
        scope: offer.scope,
        categoryId: offer.categoryId,
        productId: offer.productId,
        storeId: offer.storeId,
        minOrderAmount: offer.minOrderAmount,
        startDate,
        endDate,
        isActive: offer.isActive,
      },
    });
  }

  console.log(`✅ Offers seeded: ${demoOffers.length} (org=${organizationId})`);
  return demoOffers.length;
}

export async function seedDemo(prisma: PrismaClient, ctx: DemoSeedContext) {
  return seedOffers(prisma, { organizationId: ctx.organization.id });
}
